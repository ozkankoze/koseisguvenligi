// Bilgi tabanının veritabanı tarafı: yönetici düzeltmeleri, katalog senkronunda değişiklik kaydı.
import crypto from 'node:crypto';
import { all, one, q } from '../db.js';
import { katalog } from '../katalog.js';
import { otomatikTaban, duzeltmeUygula, ozet } from './tabani.js';

const hash = o => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 20);

// Katalog sürümü değiştiyse ürün bazında farkları kaydet (yeni / değişti / kaldırıldı)
export async function kbSenkron(db = { all, one, q }) {
  const kat = katalog();
  const m = await db.one(`SELECT value FROM meta WHERE key='kb_katalog_surum'`);
  if (m?.value === kat.version) return { degisen: 0 };
  const oto = otomatikTaban();
  const eski = new Map((await db.all('SELECT kod, hash, ozet FROM kb_state')).map(r => [r.kod, r]));
  const ilk = eski.size === 0;
  const ov = new Map((await db.all('SELECT kod, ozellik FROM kb_overrides')).map(r => [r.kod, r]));
  let degisen = 0;
  for (const u of oto.urunler) {
    const o = ozet(u), h = hash(o), e = eski.get(u.kod);
    if (!e) {
      await db.q(`INSERT INTO kb_state(kod, hash, ozet) VALUES ($1,$2,$3)`, [u.kod, h, JSON.stringify(o)]);
      if (!ilk) { await db.q(`INSERT INTO kb_changes(kod, tur, detay) VALUES ($1,'yeni',$2)`, [u.kod, JSON.stringify({ ad: u.ad })]); degisen++; }
    } else if (e.hash !== h) {
      const fark = {};
      for (const k of ['ad', 'kategori', 'urun_tipi', 'gorsel']) if (JSON.stringify(e.ozet[k]) !== JSON.stringify(o[k])) fark[k] = { eski: e.ozet[k], yeni: o[k] };
      const ok = new Set([...Object.keys(e.ozet.ozellik || {}), ...Object.keys(o.ozellik)]);
      const oz = {};
      for (const k of ok) if (JSON.stringify(e.ozet.ozellik?.[k]) !== JSON.stringify(o.ozellik[k])) oz[k] = { eski: e.ozet.ozellik?.[k] ?? null, yeni: o.ozellik[k] ?? null };
      if (Object.keys(oz).length) fark.ozellik = oz;
      if (JSON.stringify(e.ozet.teknik_tablo) !== JSON.stringify(o.teknik_tablo)) fark.teknik_tablo = { eski: e.ozet.teknik_tablo, yeni: o.teknik_tablo };
      if (JSON.stringify(e.ozet.varyantlar) !== JSON.stringify(o.varyantlar)) fark.varyantlar = { eski: e.ozet.varyantlar, yeni: o.varyantlar };
      const etkilenen = Object.keys(oz).filter(k => ov.get(u.kod)?.ozellik?.[k] !== undefined);
      if (etkilenen.length) fark.duzeltme_kontrol = etkilenen; // yönetici düzeltmesi korunur, ama kaynak değişti
      await db.q(`UPDATE kb_state SET hash=$2, ozet=$3, updated_at=now() WHERE kod=$1`, [u.kod, h, JSON.stringify(o)]);
      await db.q(`INSERT INTO kb_changes(kod, tur, detay) VALUES ($1,'degisti',$2)`, [u.kod, JSON.stringify(fark)]);
      degisen++;
    }
    eski.delete(u.kod);
  }
  for (const kod of eski.keys()) {
    await db.q(`DELETE FROM kb_state WHERE kod=$1`, [kod]);
    await db.q(`INSERT INTO kb_changes(kod, tur, detay) VALUES ($1,'kaldirildi',$2)`, [kod, JSON.stringify({})]);
    degisen++;
  }
  await db.q(`INSERT INTO meta(key,value) VALUES('kb_katalog_surum',$1) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [JSON.stringify(kat.version)]);
  return { degisen };
}

// Düzeltmeler uygulanmış bilgi tabanı
let ovCache = { imza: null, taban: null, surum: null };
export async function tabanGetir(db = { all, one }) {
  const oto = otomatikTaban();
  const imza = await db.one(`SELECT count(*)::int n, coalesce(max(updated_at)::text,'') t FROM kb_overrides`);
  const key = `${imza.n}|${imza.t}`;
  if (ovCache.imza === key && ovCache.surum === oto.version) return ovCache.taban;
  const ov = new Map((await db.all('SELECT * FROM kb_overrides')).map(r => [r.kod, r]));
  const taban = oto.urunler.map(u => duzeltmeUygula(u, ov.get(u.kod)));
  ovCache = { imza: key, taban, surum: oto.version };
  return taban;
}
export function _kbSifirla() { ovCache = { imza: null, taban: null, surum: null }; }
