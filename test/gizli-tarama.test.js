// Depoya gizli bilgi (veritabanı bağlantısı, şifre, anahtar) girmediğini denetler. Depo herkese açıktır.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const KALIPLAR = [
  [/postgres(?:ql)?:\/\/[^\s:'"`@\/]+:[^\s@'"`]+@(?!localhost|127\.0\.0\.1)[^\s'"`]+/i, 'Parolalı uzak veritabanı bağlantısı'],
  [/\bnpg_[A-Za-z0-9]{10,}/, 'Neon parolası'],
  [/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/, 'Özel anahtar'],
  [/\b(?:ADMIN_BOOTSTRAP_PASSWORD|CRON_SECRET|DATABASE_URL|PREVIEW_DATABASE_URL|SMTP_PASS|TALEP_GIZLI|VIDEO_S3_SECRET|VIDEO_S3_KEY|VIDEO_GITHUB_TOKEN)\s*=\s*['"]?[^\s'"$.:<]{6,}(?=['"\s]|$)/m, 'Ortam değişkeni değeri'],
  [/\bvercel_[A-Za-z0-9]{20,}|\bghp_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/, 'Erişim anahtarı'],
];
test('takip edilen dosyalarda gizli bilgi yok', () => {
  const dosyalar = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n')
    .filter(f => f && !/\.(webp|png|jpe?g|gz|wasm|pdf|xlsx|ico|woff2?)$|^yonetim\/vendor\/|package-lock\.json$/.test(f) && fs.existsSync(f));
  const bulgu = [];
  for (const f of dosyalar) {
    const t = fs.readFileSync(f, 'utf8');
    for (const [re, ad] of KALIPLAR) if (re.test(t)) bulgu.push(`${f}: ${ad}`);
  }
  assert.deepEqual(bulgu, []);
  assert.ok(!dosyalar.some(f => /(^|\/)\.env(\.|$)/.test(f)), '.env dosyası depoda olmamalı');
});
