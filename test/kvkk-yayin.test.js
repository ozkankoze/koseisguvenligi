// Yayın kilidi: KVKK metninde karar bekleyen alan (KVKK-KARAR) varken teklif formu ana dalda (main) yayına çıkamaz.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

test('KVKK metninde karar bekleyen alan varsa form sayfaları ana dalda bulunamaz', () => {
  let dal = process.env.VERCEL_GIT_COMMIT_REF || '';
  try { dal = dal || execSync('git rev-parse --abbrev-ref HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {}
  const kvkk = fs.readFileSync(new URL('../kvkk/index.html', import.meta.url), 'utf8');
  const formVar = fs.existsSync(new URL('../teklif-al/index.html', import.meta.url));
  if (dal === 'main' && formVar) assert.ok(!kvkk.includes('KVKK-KARAR'), 'KVKK metni onaylanmadan form main dalına alınamaz');
  if (!kvkk.includes('KVKK-KARAR')) assert.ok(!/Taslak metindir/.test(kvkk), 'onaylı metinde taslak uyarısı kalmamalı');
});
