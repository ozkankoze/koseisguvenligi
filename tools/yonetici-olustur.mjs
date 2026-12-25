// Panel kullanıcısı oluşturur veya şifresini sıfırlar.
// Kullanım: DATABASE_URL=... node tools/yonetici-olustur.mjs eposta@ornek.com "Ad Soyad" [yonetici|satis]
// Şifre komut satırından değil, gizli girişle sorulur.
import readline from 'node:readline';
import { migrate, one, q, closePool } from '../api/_lib/db.js';
import { hashPassword, passwordProblem } from '../api/_lib/auth.js';

const [email, name = 'Yönetici', role = 'yonetici'] = process.argv.slice(2);
if (!email || !['yonetici', 'satis'].includes(role)) { console.error('Kullanım: node tools/yonetici-olustur.mjs eposta "Ad" [yonetici|satis]'); process.exit(1); }
const ask = prompt => new Promise(r => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = s => { if (!rl.muted) rl.output.write(s); };
  rl.question(prompt, a => { rl.close(); process.stdout.write('\n'); r(a); }); rl.muted = true;
});
const pw = process.env.NEW_PASSWORD || await ask('Şifre: ');
const err = passwordProblem(pw); if (err) { console.error(err); process.exit(1); }
await migrate();
const ex = await one('SELECT id FROM users WHERE lower(email)=$1', [email.toLowerCase()]);
if (ex) { await q('UPDATE users SET pass_hash=$1, name=$2, role=$3, active=true WHERE id=$4', [hashPassword(pw), name, role, ex.id]); await q('DELETE FROM sessions WHERE user_id=$1', [ex.id]); console.log('Kullanıcı güncellendi:', email); }
else { await q('INSERT INTO users(email,name,role,pass_hash) VALUES ($1,$2,$3,$4)', [email.toLowerCase(), name, role, hashPassword(pw)]); console.log('Kullanıcı oluşturuldu:', email); }
await closePool();
