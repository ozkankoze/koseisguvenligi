// Sunucu tarafı doğrulama yardımcıları. İstemciden gelen hiçbir değere güvenilmez.
import { olcekli } from '../../yonetim/js/hesap.js';

export class HttpError extends Error {
  constructor(status, message, fields) { super(message); this.status = status; this.fields = fields; }
}

export class V {
  constructor(src) { this.src = src && typeof src === 'object' ? src : {}; this.errors = {}; }
  fail(k, m) { if (!this.errors[k]) this.errors[k] = m; return null; }
  done() {
    const keys = Object.keys(this.errors);
    if (keys.length) throw new HttpError(400, this.errors[keys[0]], this.errors);
  }
  str(k, { req = false, max = 200, min = 0, label = k } = {}) {
    let v = this.src[k];
    if (v === undefined || v === null) v = '';
    if (typeof v === 'number') v = String(v);
    if (typeof v !== 'string') return this.fail(k, `${label} geçersiz.`);
    v = v.replace(/\u0000/g, '').trim();
    if (req && !v) return this.fail(k, `${label} zorunlu.`);
    if (v.length > max) return this.fail(k, `${label} en fazla ${max} karakter olabilir.`);
    if (v && v.length < min) return this.fail(k, `${label} en az ${min} karakter olmalı.`);
    return v || null;
  }
  email(k, { req = false, label = 'E-posta' } = {}) {
    const v = this.str(k, { req, max: 160, label });
    if (v && !/^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]{2,}$/.test(v)) return this.fail(k, `${label} geçerli değil.`);
    return v ? v.toLowerCase() : null;
  }
  phone(k, { label = 'Telefon' } = {}) {
    const v = this.str(k, { max: 40, label });
    if (v && !/^[+\d][\d\s().-]{6,}$/.test(v)) return this.fail(k, `${label} geçerli değil.`);
    return v;
  }
  date(k, { req = false, label = k } = {}) {
    const v = this.str(k, { req, max: 10, label });
    if (!v) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    const d = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (!d || d.getUTCDate() !== +m[3] || +m[1] < 2000 || +m[1] > 2100) return this.fail(k, `${label} geçerli bir tarih değil.`);
    return v;
  }
  oneOf(k, list, { req = true, label = k, def } = {}) {
    const v = this.src[k] ?? def;
    if ((v === undefined || v === null || v === '') && !req) return null;
    if (!list.includes(v)) return this.fail(k, `${label} geçersiz.`);
    return v;
  }
  int(k, { req = false, min = 1, max = 2147483647, label = k } = {}) {
    const v = this.src[k];
    if (v === undefined || v === null || v === '') return req ? this.fail(k, `${label} zorunlu.`) : null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) return this.fail(k, `${label} geçersiz.`);
    return n;
  }
  // ondalıklı sayı, metin olarak döner (numeric sütunlara olduğu gibi yazılır)
  dec(k, { req = false, scale = 2, min = 0, max = 1e9, label = k, def = null } = {}) {
    let v = this.src[k];
    if (v === undefined || v === null || v === '') { if (req) return this.fail(k, `${label} zorunlu.`); return def; }
    const s = olcekli(v, scale);
    if (s === null) return this.fail(k, `${label} sayı olmalı.`);
    const n = Number(s) / 10 ** scale;
    if (n < min || n > max) return this.fail(k, `${label} ${min} ile ${max} arasında olmalı.`);
    const neg = s < 0n; const a = neg ? -s : s;
    const base = 10n ** BigInt(scale);
    return `${neg ? '-' : ''}${a / base}.${String(a % base).padStart(scale, '0')}`;
  }
  bool(k) { return this.src[k] === true || this.src[k] === 'true' || this.src[k] === 1; }
}

export const vergiNoGecerli = s => !s || /^\d{10,11}$/.test(s.replace(/\s/g, ''));
