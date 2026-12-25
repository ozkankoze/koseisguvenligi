import crypto from 'node:crypto';
import { q, one } from './db.js';
import { HttpError } from './valid.js';

const COOKIE = 'kose_yonetim';
const SESSION_HOURS = 12;
const MAX_FAIL = 5;           // 15 dakikada en fazla 5 hatalı deneme
const FAIL_WINDOW_MIN = 15;

// scrypt: N=2^15, r=8, p=1
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$32768$8$1$${salt.toString('base64')}$${key.toString('base64')}`;
}
export function verifyPassword(pw, stored) {
  try {
    const [alg, N, r, p, s, k] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const key = Buffer.from(k, 'base64');
    const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), key.length, { N: +N, r: +r, p: +p, maxmem: 64 * 1024 * 1024 });
    return crypto.timingSafeEqual(key, got);
  } catch { return false; }
}
// Kullanıcı yoksa da aynı süre harcansın (kullanıcı adı tahmini zorlaşsın)
const DUMMY = hashPassword(crypto.randomBytes(12).toString('hex'));

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return 'Şifre en az 10 karakter olmalı.';
  if (pw.length > 200) return 'Şifre çok uzun.';
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(pw) || !/\d/.test(pw)) return 'Şifre harf ve rakam içermeli.';
  return null;
}

const sha = t => crypto.createHash('sha256').update(t).digest('hex');

export function clientIp(req) {
  const f = req.headers['x-forwarded-for'];
  return (Array.isArray(f) ? f[0] : (f || '')).split(',')[0].trim() || req.socket?.remoteAddress || '';
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function isHttps(req) {
  return req.headers['x-forwarded-proto'] === 'https' || process.env.VERCEL === '1';
}

function setCookie(req, res, value, maxAge) {
  const parts = [`${COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAge}`];
  if (isHttps(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export async function login(req, res, email, password) {
  const ip = clientIp(req);
  const em = String(email || '').trim().toLowerCase();
  const key = `${ip}|${em}`;
  const ipKey = `${ip}|*`;
  const say = async k => (await one(
    `SELECT count(*)::int n FROM login_attempts WHERE key=$1 AND NOT ok AND at > now() - make_interval(mins => $2)`, [k, FAIL_WINDOW_MIN])).n;
  // hesap başına 5, IP başına 20 hatalı deneme / 15 dk
  if (await say(key) >= MAX_FAIL || await say(ipKey) >= MAX_FAIL * 4) {
    throw new HttpError(429, `Çok fazla hatalı deneme. ${FAIL_WINDOW_MIN} dakika sonra tekrar deneyin.`);
  }
  const user = await one('SELECT * FROM users WHERE lower(email)=$1', [em]);
  const ok = verifyPassword(String(password || ''), user ? user.pass_hash : DUMMY) && !!user && user.active;
  await q('INSERT INTO login_attempts(key, ok) VALUES ($1,$2),($3,$2)', [key, ok, ipKey]);
  await q(`DELETE FROM login_attempts WHERE at < now() - interval '2 days'`);
  if (!ok) throw new HttpError(401, 'E-posta veya şifre hatalı.');
  const token = crypto.randomBytes(32).toString('base64url');
  await q(`INSERT INTO sessions(token_hash,user_id,expires_at,ip,ua) VALUES ($1,$2, now() + make_interval(hours => $3), $4, $5)`,
    [sha(token), user.id, SESSION_HOURS, ip, String(req.headers['user-agent'] || '').slice(0, 300)]);
  await q('UPDATE users SET last_login=now() WHERE id=$1', [user.id]);
  await q(`DELETE FROM sessions WHERE expires_at < now()`);
  setCookie(req, res, token, SESSION_HOURS * 3600);
  return publicUser(user);
}

export async function logout(req, res) {
  const t = parseCookies(req)[COOKIE];
  if (t) await q('DELETE FROM sessions WHERE token_hash=$1', [sha(t)]);
  setCookie(req, res, '', 0);
}

export async function currentUser(req, res) {
  const t = parseCookies(req)[COOKIE];
  if (!t || t.length > 100) return null;
  const row = await one(
    `SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.expires_at > now() AND u.active`, [sha(t)]);
  if (!row) return null;
  // kayan süre: son 6 saate girildiyse uzat
  if (new Date(row.expires_at) - Date.now() < (SESSION_HOURS / 2) * 3600e3) {
    await q(`UPDATE sessions SET expires_at = now() + make_interval(hours => $2) WHERE token_hash=$1`, [sha(t), SESSION_HOURS]);
    setCookie(req, res, t, SESSION_HOURS * 3600);
  }
  return publicUser(row);
}

export async function dropOtherSessions(userId, req) {
  const t = parseCookies(req)[COOKIE];
  await q('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [userId, sha(t || '')]);
}

export function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, role: u.role, must_change_password: !!u.must_change_password };
}
