// Web sitesinden gelen teklif talepleri (herkese açık uç nokta: /api/teklif-talebi/).
// Güvenlik ilkeleri:
//  - Dosyalar yalnızca veritabanına (request_files) yazılır; diske, site klasörlerine veya depoya yazılmaz.
//  - Dosya türü uzantıya değil içeriğin imzasına göre belirlenir; izin verilenler: PDF, XLSX, CSV, JPEG, PNG, WebP.
//  - Müşteriye yalnızca referans numarası döner; analiz sonucu, fiyat veya muadil bilgisi asla dönmez.
//  - IP adresi saklanmaz; hız sınırı için yalnızca tuzlu özeti tutulur ve 2 gün sonra silinir.
import crypto from 'node:crypto';
import { one, all, tx } from '../db.js';
import { HttpError } from '../valid.js';

export const LIMIT = {
  dosya: 5,                     // en fazla dosya
  dosyaBoyut: 4 * 1024 * 1024,  // dosya başına
  toplam: 4.2 * 1024 * 1024,    // istek gövdesi (Vercel sınırı 4,5 MB)
  saatlikIp: 5, gunlukIp: 15, gunlukToplam: 300,
  minSure: 3000,                // form açıldıktan sonra en az 3 sn (bot filtresi)
  sepet: 100,
};

const UZ = { pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** İçeriğe göre dosya türü: 'pdf' | 'xlsx' | 'csv' | 'jpg' | 'png' | 'webp' | null */
export function dosyaTuru(buf, ad = '') {
  if (!buf || buf.length < 8) return null;
  const ext = String(ad).toLowerCase().split('.').pop();
  if (buf.slice(0, 5).toString('latin1') === '%PDF-') return 'pdf';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  if (buf.readUInt32LE(0) === 0x04034b50) {
    // ZIP: yalnızca Excel çalışma kitabı (makrolu .xlsm ve diğer ZIP içerikleri reddedilir)
    const icerik = buf.toString('latin1');
    if (icerik.includes('xl/workbook.xml') && !icerik.includes('vbaProject.bin') && !icerik.includes('macroEnabled')) return 'xlsx';
    return null;
  }
  if (['csv', 'txt', 'tsv'].includes(ext)) {
    if (buf.includes(0)) return null;                                // ikili içerik
    const s = buf.toString('utf8');
    if (s.includes('\uFFFD') && !/[\u00c0-\u017f]/.test(s)) return null; // geçersiz UTF-8
    return 'csv';
  }
  return null;
}

/** Gövde biçimi: [4 bayt BE başlık uzunluğu][başlık JSON][dosya baytları art arda] */
export function govdeCoz(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 6) throw new HttpError(400, 'Geçersiz istek.');
  const n = buf.readUInt32BE(0);
  if (n < 2 || n > 200000 || 4 + n > buf.length) throw new HttpError(400, 'Geçersiz istek.');
  let bas;
  try { bas = JSON.parse(buf.slice(4, 4 + n).toString('utf8')); } catch { throw new HttpError(400, 'Geçersiz istek.'); }
  const dosyalar = Array.isArray(bas.files) ? bas.files : [];
  if (dosyalar.length > LIMIT.dosya) throw new HttpError(400, `En fazla ${LIMIT.dosya} dosya yükleyebilirsiniz.`);
  let o = 4 + n; const out = [];
  for (const f of dosyalar) {
    const size = Number(f?.size);
    if (!Number.isInteger(size) || size <= 0) throw new HttpError(400, 'Dosya bilgisi geçersiz.');
    if (size > LIMIT.dosyaBoyut) throw new HttpError(413, `"${String(f.name || '').slice(0, 60)}" 4 MB sınırını aşıyor.`);
    if (o + size > buf.length) throw new HttpError(400, 'Dosya eksik geldi; lütfen tekrar deneyin.');
    out.push({ ad: temizAd(f.name), data: buf.slice(o, o + size) }); o += size;
  }
  if (o !== buf.length) throw new HttpError(400, 'Geçersiz istek.');
  return { form: bas.form || {}, sepet: Array.isArray(bas.sepet) ? bas.sepet : [], dosyalar: out };
}

export function temizAd(ad) {
  let s = String(ad || 'dosya').normalize('NFC').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.split(' ').filter(p => !/^\.+$/.test(p)).join(' ').replace(/^[.\s]+/, '');
  if (s.length > 120) { const e = s.lastIndexOf('.'); s = e > 0 && s.length - e <= 6 ? s.slice(0, 120 - (s.length - e)) + s.slice(e) : s.slice(0, 120); }
  return s || 'dosya';
}

const metin = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);

/** Form alanlarını doğrular; hata varsa alan bazlı mesajlarla 400 */
export function formDogrula(f) {
  const h = {};
  const firma = metin(f.firma, 160), yetkili = metin(f.yetkili, 120), telefon = metin(f.telefon, 40), eposta = metin(f.eposta, 160).toLowerCase(), aciklama = metin(f.aciklama, 3000);
  if (firma.length < 2) h.firma = 'Firma adını yazın.';
  if (yetkili.length < 3 || !/\s/.test(yetkili)) h.yetkili = 'Yetkili adını ve soyadını yazın.';
  const rakam = telefon.replace(/\D/g, '');
  if (rakam.length < 10 || rakam.length > 13) h.telefon = 'Geçerli bir telefon numarası yazın.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(eposta)) h.eposta = 'Geçerli bir e-posta adresi yazın.';
  if (f.kvkk !== true) h.kvkk = 'Aydınlatma metnini onaylayın.';
  if (Object.keys(h).length) throw Object.assign(new HttpError(400, 'Lütfen işaretli alanları kontrol edin.'), { fields: h });
  return { firma, yetkili, telefon, eposta, aciklama };
}

export function ipOzeti(ip) {
  const tuz = process.env.TALEP_GIZLI || process.env.CRON_SECRET || process.env.DATABASE_URL || 'kose';
  return crypto.createHash('sha256').update(`${tuz}|${ip || '-'}`).digest('hex').slice(0, 32);
}

export async function hizSiniri(ipHash) {
  const r = await one(`SELECT
      count(*) FILTER (WHERE ip_hash=$1 AND created_at > now() - interval '1 hour')::int saat,
      count(*) FILTER (WHERE ip_hash=$1 AND created_at > now() - interval '1 day')::int gun,
      count(*) FILTER (WHERE created_at > now() - interval '1 day')::int toplam
    FROM web_submissions WHERE created_at > now() - interval '1 day'`, [ipHash]);
  if (r.saat >= LIMIT.saatlikIp || r.gun >= LIMIT.gunlukIp) throw new HttpError(429, 'Kısa sürede çok fazla talep gönderildi. Lütfen daha sonra tekrar deneyin veya bizi arayın.');
  if (r.toplam >= LIMIT.gunlukToplam) throw new HttpError(429, 'Şu anda talep alınamıyor. Lütfen telefon veya WhatsApp ile ulaşın.');
}

const HARF = 'ABCDEFGHJKLMNPRSTUVYZ23456789';
export function refUret(t = new Date()) {
  const tr = new Date(t.getTime() + 3 * 3600e3);   // Türkiye saati
  const g = tr.toISOString().slice(2, 10).replace(/-/g, '');
  const r = crypto.randomBytes(5); let k = '';
  for (const b of r) k += HARF[b % HARF.length];
  return `KT-${g}-${k}`;
}

/** Talebi doğrular, analiz eder ve kaydeder. Dönüş: { ref } (müşteriye yalnızca bu gösterilir) */
export async function webTalebiKaydet({ form, sepet, dosyalar }, { ipHash, userAgent } = {}) {
  const k = formDogrula(form);
  // tuzak alan ve süre kontrolü (bot filtresi) — sessizce reddedilir
  if (metin(form.web, 200)) throw Object.assign(new HttpError(400, 'Talep alınamadı.'), { spam: true });
  const t0 = Number(form.t0), gecen = Date.now() - t0;
  if (!Number.isFinite(t0) || gecen < LIMIT.minSure || gecen > 7 * 86400e3) throw Object.assign(new HttpError(400, 'Formu doldururken bir sorun oluştu. Sayfayı yenileyip tekrar deneyin.'), { spam: true });
  // sepet
  const sepetTemiz = sepet.slice(0, LIMIT.sepet).map(i => ({ kod: metin(i?.code, 40).toUpperCase(), ad: metin(i?.name, 160), adet: Math.max(1, Math.min(100000, parseInt(i?.q, 10) || 1)), not: metin(i?.note, 120) }))
    .filter(i => /^[A-Z0-9][A-Z0-9\-\/\.]{1,39}$/.test(i.kod));
  if (!dosyalar.length && !sepetTemiz.length) throw new HttpError(400, 'Lütfen en az bir dosya yükleyin veya teklif sepetinize ürün ekleyin.');
  // dosya türleri
  const turlu = dosyalar.map((f, i) => {
    const tur = dosyaTuru(f.data, f.ad);
    if (!tur) throw new HttpError(415, `"${f.ad}" desteklenmeyen bir dosya. PDF, Excel (.xlsx), CSV veya JPG/PNG/WebP görsel yükleyin.`);
    let ad = f.ad; const uz = { pdf: 'pdf', xlsx: 'xlsx', csv: 'csv', jpg: 'jpg', png: 'png', webp: 'webp' }[tur];
    const mevcut = ad.toLowerCase().split('.').pop();
    if (!(mevcut === uz || (tur === 'jpg' && mevcut === 'jpeg') || (tur === 'csv' && ['txt', 'tsv'].includes(mevcut)))) ad = `${ad.replace(/\.[a-z0-9]{1,5}$/i, '')}.${uz}`;
    return { ...f, ad, tur, mime: UZ[tur], sira: i + 1, sha: crypto.createHash('sha256').update(f.data).digest('hex') };
  }).filter((f, i, a) => a.findIndex(x => x.sha === f.sha) === i)   // aynı dosya iki kez seçildiyse bir kez saklanır
    .map((f, i) => ({ ...f, sira: i + 1 }));

  // tekrarlanan gönderim (çift tıklama, sayfa yenileme, yeniden deneme): aynı içerik 30 dk içinde ikinci kez kaydedilmez
  const parmak = crypto.createHash('sha256').update(JSON.stringify([k.eposta, k.telefon.replace(/\D/g, '').slice(-10), k.firma.toLocaleLowerCase('tr'), k.aciklama,
    turlu.map(f => f.sha).sort(), sepetTemiz.map(i => [i.kod, i.adet, i.not]).sort()])).digest('hex').slice(0, 40);
  const onceki = await one(`SELECT ref_no FROM requests WHERE channel='web' AND contact->>'parmak'=$1 AND created_at > now() - interval '30 minutes' ORDER BY id LIMIT 1`, [parmak]);
  if (onceki) return { ref: onceki.ref_no, tekrar: true };

  // analiz: mevcut teknik eşleştirme motoru
  const { izoleAnaliz } = await import('./izole.js');
  const { tabanGetir, kbSenkron } = await import('../bilgi/kb.js');
  const { ogrenmeHazirla } = await import('../bilgi/motor.js');
  await kbSenkron();
  const taban = await tabanGetir();
  const ogrenilen = ogrenmeHazirla(await all('SELECT * FROM learned_matches WHERE active'));
  const satirlar = []; const notlar = []; let belge = null; const yontem = []; const bolumler = [];
  const bitis = Date.now() + 40000;   // toplam analiz bütçesi (Vercel süre sınırı 60 sn)
  for (const f of turlu) {
    if (!['pdf', 'xlsx', 'csv'].includes(f.tur)) { f.not = 'Görsel — yönetici tarafından incelenecek'; continue; }
    const kalan = bitis - Date.now();
    if (kalan < 3000) { f.not = 'Süre yetmediği için otomatik analiz yapılmadı — dosyayı açıp inceleyin'; notlar.push(`${f.ad}: otomatik analiz yapılmadı (süre)`); continue; }
    try {
      const a = await izoleAnaliz({ buf: f.data, ext: f.tur }, taban, ogrenilen, { sureMs: Math.min(25000, kalan) });
      for (const s of a.satirlar) satirlar.push({ s, dosya: f.ad });
      f.satir = a.satirlar.length;
      if (!a.satirlar.length) f.not = f.tur === 'pdf' ? 'Ürün satırı okunamadı (taranmış belge olabilir) — dosyayı açıp inceleyin veya panelden OCR ile yükleyin' : 'Ürün satırı bulunamadı — dosyayı açıp inceleyin';
      if (!belge && a.belge && (a.belge.talep_no || a.belge.firma)) belge = a.belge;
      yontem.push(`${f.ad}: ${a.yontem}`);
      if (Array.isArray(a.bolumler)) bolumler.push(...a.bolumler);
      for (const u of a.uyarilar || []) notlar.push(`${f.ad}: ${typeof u === 'string' ? u : u.mesaj || JSON.stringify(u)}`);
    } catch (e) {
      f.not = 'Otomatik analiz yapılamadı — dosyayı açıp inceleyin';
      notlar.push(`${f.ad}: otomatik analiz yapılamadı (${{ sure: 'zaman aşımı', bellek: 'dosya işlenemeyecek kadar karmaşık' }[e.kod] || 'okunamadı'})`);
    }
  }
  if (sepetTemiz.length) {
    const text = sepetTemiz.map(i => `${i.kod} ${i.ad}${i.not ? ` (${i.not})` : ''} ${i.adet} adet`).join('\n');
    try {
      const a = await izoleAnaliz({ text }, taban, ogrenilen, { sureMs: 15000 });
      for (const s of a.satirlar) satirlar.push({ s, dosya: 'Web sitesi teklif sepeti' });
      yontem.push(`teklif sepeti: ${sepetTemiz.length} ürün`);
    } catch { notlar.push('Teklif sepeti otomatik analiz edilemedi'); }
  }
  if (k.aciklama) notlar.unshift(`Müşteri açıklaması: ${k.aciklama}`);

  // kayıtlı müşteri önerisi (otomatik bağlanmaz; yönetici karar verir)
  const tel10 = k.telefon.replace(/\D/g, '').slice(-10);
  const es = await one(`SELECT id, company, CASE WHEN lower(email)=$1 THEN 'e-posta' ELSE 'telefon' END neden FROM customers WHERE deleted_at IS NULL AND (lower(email)=$1
      OR (length($2) = 10 AND ($2 = right(regexp_replace(coalesce(phone,''), '\\D', '', 'g'), 10) OR $2 = right(regexp_replace(coalesce(whatsapp,''), '\\D', '', 'g'), 10))))
    ORDER BY (lower(email)=$1) DESC, id LIMIT 1`, [k.eposta, tel10]);
  const contact = { ...k, kvkk_onay: new Date().toISOString(), acik_riza: form.acik_riza === true ? new Date().toISOString() : null, parmak, tarayici: metin(userAgent, 160), sepet: sepetTemiz.length, eslesen_musteri: es ? { id: es.id, company: es.company, neden: es.neden } : null };

  return tx(async db => {
    await db.q('SELECT pg_advisory_xact_lock(hashtext($1))', [parmak]);
    const ayni = await db.one(`SELECT ref_no FROM requests WHERE channel='web' AND contact->>'parmak'=$1 AND created_at > now() - interval '30 minutes' ORDER BY id LIMIT 1`, [parmak]);
    if (ayni) return { ref: ayni.ref_no, tekrar: true };
    let ref, r;
    for (let i = 0; i < 5 && !r; i++) {
      ref = refUret();
      if (await db.one('SELECT 1 FROM requests WHERE ref_no=$1', [ref])) continue;
      const ilk = turlu.find(f => ['pdf', 'xlsx', 'csv'].includes(f.tur)) || turlu[0];
      r = await db.one(`INSERT INTO requests(customer_id, source, channel, ref_no, contact, title, filename, mime, size, file_data, created_by, ocr, sections, method, notes, doc_info)
        VALUES (NULL,'web','web',$1,$2,$3,$4,$5,$6,$7,NULL,false,$8,$9,$10,$11) RETURNING id`,
        [ref, JSON.stringify(contact), `${k.firma} — web talebi`, ilk?.ad || null, ilk?.mime || null, ilk ? ilk.data.length : null, ilk ? ilk.data : null,
         JSON.stringify(bolumler), yontem.join(' · ') || 'web sitesi', JSON.stringify(notlar), JSON.stringify(belge || {})]);
    }
    if (!r) throw new HttpError(500, 'Talep kaydedilemedi, lütfen tekrar deneyin.');
    for (const f of turlu) {
      await db.q(`INSERT INTO request_files(request_id, position, filename, mime, kind, size, sha256, data, lines, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [r.id, f.sira, f.ad, f.mime, f.tur, f.data.length, f.sha, f.data, f.satir || 0, f.not || null]);
    }
    const { satirKaydi: kayit } = await import('./analiz.js');
    let pos = 0;
    for (const { s, dosya } of satirlar) {
      const x = kayit(s);
      x.analysis = { ...(x.analysis || {}), kaynak_dosya: dosya };
      await db.q(`INSERT INTO request_lines(request_id, position, raw, req_code, req_desc, qty, attrs, candidates, suggestion, match_kind, confidence, warnings,
        seq, req_name, req_tech, unit, qty_raw, qty_certain, page, image, analysis)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [r.id, ++pos, x.raw.slice(0, 2000), x.req_code, x.req_desc, x.qty, JSON.stringify(x.attrs), JSON.stringify(x.candidates), x.suggestion, x.match_kind, x.confidence,
         JSON.stringify(x.warnings), x.seq, x.req_name, x.req_tech, x.unit, x.qty_raw, x.qty_certain, x.page, x.image ? JSON.stringify(x.image) : null, JSON.stringify(x.analysis)]);
    }
    await db.q(`INSERT INTO web_submissions(ip_hash, ok) VALUES ($1, true)`, [ipHash || '-']);
    await db.q(`DELETE FROM web_submissions WHERE created_at < now() - interval '2 days'`);
    await db.q(`INSERT INTO audit_log(user_id,user_name,action,entity,entity_id,detail,ip) VALUES (NULL,'Web sitesi','web_talebi_alindi','talep',$1,$2,NULL)`,
      [String(r.id), JSON.stringify({ ref, dosya: turlu.length, satir: satirlar.length, sepet: sepetTemiz.length })]);
    return { ref, id: r.id, firma: k.firma, yetkili: k.yetkili, dosyaSayisi: turlu.length, sepetSayisi: sepetTemiz.length, satirSayisi: satirlar.length };
  });
}
