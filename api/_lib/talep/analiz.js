// Talep analizi: belge → yapılandırılmış talep satırları → bilgi tabanıyla ürün önerisi.
import { pdfTalepOku } from './pdfyapi.js';
import { satirlariTamamla, bolumleriAyir, hucreliTablo, adetOku, BOLUM_RE } from './tablo.js';
import { readXlsx, readCsv } from '../xlsx.js';
import { ticariSatirMi, satirTemizle, belgeBilgisi, ISTEK_AD } from './belge.js';
import { urunOner, aileTespit, kodlariAyikla } from '../bilgi/motor.js';
import { norm } from '../bilgi/sozluk.js';
import { HttpError } from '../valid.js';

// Başlıksız metin (yapıştırma / OCR): her satır bir kalem; "N adet" yalnızca satır sonunda adet sayılır;
// parantezle ya da küçük harfle başlayan devam satırları önceki kaleme eklenir; koşul bölümü ayrılır.
export function metinTablosu(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
  const satirlar = [], parcalar = [];
  let bitti = false;
  for (const l of lines) {
    const t = l.trim();
    if (bitti || BOLUM_RE.test(t)) { bitti = true; parcalar.push({ text: t, sonra: true }); continue; }
    const n = norm(t);
    if (/^(sira|no|urun|malzeme|kod)\b.*\b(adet|miktar)\b/.test(n)) continue; // başlık satırı
    if (/^(genel )?toplam\b/.test(n)) continue;
    let m = t.match(/^(.*?)[\s|;:,-]+(\d+(?:[.,]\d+)?)\s*(adet|ad\.?|pcs|pc|takım|takim|set|kutu|paket)\.?\s*$/i);
    const bas = !m && t.match(/^\s*(\d+(?:[.,]\d+)?)\s*(adet|pcs|takım|takim|set)\b\.?\s*(.+)$/i);
    if (bas) m = [t, bas[3], bas[1], bas[2]];
    const onceki = satirlar[satirlar.length - 1];
    if (!m && onceki && (/^[(\-–•·]/.test(t) || /^[a-zçğıöşü]/.test(t))) { onceki.ad += ' ' + t; onceki.ham += ' ' + t; continue; }
    let ad = m ? m[1] : t; const a = m ? adetOku(`${m[2]} ${m[3]}`) : { adet: null, birim: null, ham: '', kesin: false };
    ad = ad.replace(/^\s*\d{1,3}[).-]?\s+/, '').split(/\t|\s{3,}|\s\|\s/).map(x => x.trim()).filter(Boolean).join(' · ');
    satirlar.push({ sira: String(satirlar.length + 1), ad, kod: null, teknik: null, adet: a.adet, birim: a.birim, adet_ham: a.ham, adet_kesin: !!a.kesin && a.adet !== null, ham: t.slice(0, 500) });
  }
  return { satirlar, bolumler: bolumleriAyir(parcalar), yontem: 'metin satırları' };
}

// Teknik şartname / numaralı madde düzeni (tablo yok): "2.1 Emniyet asma kilidi – 20 adet: ..." gibi maddeler.
// Yalnızca ürün tipi ya da katalog kodu içeren maddeler kalem sayılır; genel hükümler (teslim, muayene, belge) ürün değildir.
const MADDE_RE = /^\s*(?:(\d{1,2}(?:\.\d{1,2}){0,3})[.)]?|madde\s+\d+[.:)]?|[a-h]\))\s+/i;
const ADET_RE = /(?:[–—-]\s*|\b(?:miktar[ıi]?|adet)\s*[:=]?\s*)(\d+(?:[.,]\d+)?)\s*(adet|ad\.?|pcs|pc|takım|takim|set)\b|^\s*(\d+(?:[.,]\d+)?)\s*(adet|pcs|takım|takim|set)\b|\b(\d+(?:[.,]\d+)?)\s*(adet|pcs)\b/i;
export function sartnameTablosu(text) {
  const lines = String(text || '').split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim());
  const paralar = [];
  for (const l of lines) {
    if (MADDE_RE.test(l) || !paralar.length) paralar.push({ no: (l.match(MADDE_RE) || [])[1] || null, metin: l.replace(MADDE_RE, '').trim() });
    else paralar[paralar.length - 1].metin += ' ' + l.trim();
  }
  const satirlar = [], genel = [], basliklar = [];
  for (const p of paralar) {
    const t = p.metin.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const kodlar = kodlariAyikla(t);
    const tip = aileTespit(t).aile;
    const m = t.match(ADET_RE);
    const buyukHarf = t === t.toLocaleUpperCase('tr') && t.length < 90;
    if ((tip || kodlar.ic.length) && !buyukHarf && (m || /olacakt[ıi]r|uygun|kapasiteli|tip\b/i.test(t))) {
      const adetMetni = m ? `${m[1] || m[3] || m[5]} ${m[2] || m[4] || m[6]}` : '';
      const a = m ? adetOku(adetMetni) : { adet: null, birim: null, ham: '', kesin: false };
      const temiz = m ? t.replace(m[0], ' ').replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ').trim() : t;
      const [ad, ...kalan] = temiz.split(/\s*[:;]\s+|,\s+(?=[A-ZÇĞİÖŞÜa-zçğıöşü])/);
      satirlar.push({ sira: p.no || String(satirlar.length + 1), ad: ad.replace(/[.,;:\s–-]+$/, ''), teknik: kalan.join(', ').replace(/[.\s]+$/, '') || null, kod: kodlar.ic[0] || null,
        adet: a.adet, birim: a.birim, adet_ham: a.ham || adetMetni, adet_kesin: !!a.kesin && a.adet !== null, ham: `${p.no ? p.no + ' ' : ''}${t}`.slice(0, 500) });
    } else if (buyukHarf) basliklar.push(t);
    else genel.push(`${p.no ? p.no + ' ' : ''}${t}`);
  }
  const bolumler = [];
  if (basliklar.length) bolumler.push({ tur: 'giris', baslik: 'Belge başlığı ve bölüm başlıkları', metin: basliklar.join('\n') });
  if (genel.length) bolumler.push({ tur: 'kosullar', baslik: 'Şartnamenin genel maddeleri (ürün değil)', maddeler: genel });
  return { satirlar, bolumler, yontem: 'teknik şartname (numaralı maddeler)' };
}
const sartnameMi = text => {
  const l = String(text || '').split(/\r?\n/).filter(x => x.trim());
  return l.filter(x => MADDE_RE.test(x)).length >= 3 && l.some(x => MADDE_RE.test(x) && aileTespit(x).aile);
};

export async function talepAnaliz({ buf = null, ext = '', text = null }, taban, secenek = {}) {
  let tablo = null;
  const uyarilar = [];
  if (text) tablo = sartnameMi(text) ? sartnameTablosu(text) : metinTablosu(text);
  else if (buf.slice(0, 5).toString() === '%PDF-') {
    const r = await pdfTalepOku(buf);
    if (r) {
      tablo = { satirlar: satirlariTamamla(r.kayitlar, r.kolonlar), bolumler: bolumleriAyir(r.bolumler), yontem: r.yontem, kolonlar: r.kolonlar.map(k => ({ rol: k.rol, baslik: k.baslik })) };
      uyarilar.push(...r.uyarilar);
    } else {
      // tablo başlığı bulunamadı: metni satır satır oku, kullanıcıyı uyar
      const { readPdf } = await import('../pdftext.js');
      const sheets = await readPdf(buf);
      const duz = sheets.flatMap(s => s.rows.map(r => r.join('    '))).join('\n');
      if (sartnameMi(duz)) {
        tablo = sartnameTablosu(duz);
        uyarilar.push('Belge tablo değil, numaralı madde düzeninde (teknik şartname). Yalnızca ürün tanımlayan maddeler kalem olarak alındı; genel maddeler ayrı gösterildi.');
      } else {
        tablo = metinTablosu(duz);
        tablo.yontem = 'başlıksız PDF (metin satırları)';
        uyarilar.push('PDF\'te tablo başlığı (ürün / adet sütunları) bulunamadı; kalemler metin satırlarından çıkarıldı. Satırları belgeyle karşılaştırın.');
      }
    }
  } else if (buf.readUInt32LE(0) === 0x04034b50) {
    tablo = hucreliTablo(readXlsx(buf));
    if (!tablo) throw new HttpError(422, 'Excel dosyasında tablo başlığı (ürün adı / kodu ve adet sütunları) bulunamadı.');
  } else if (buf.readUInt32LE(0) === 0xe011cfd0) {
    throw new HttpError(415, 'Eski Excel (.xls) biçimi desteklenmiyor. Dosyayı Excel\'de "XLSX" olarak kaydedip yükleyin.');
  } else if (['csv', 'txt', 'tsv'].includes(ext)) {
    const sheets = readCsv(buf.toString('utf8').replace(/^\uFEFF/, ''));
    tablo = hucreliTablo(sheets) || metinTablosu(buf.toString('utf8'));
  } else throw new HttpError(415, 'Desteklenen dosyalar: PDF, XLSX, CSV.');

  // ürün satırı gibi görünen ticari satırlar (yanıt / teslim süresi, ödeme, nakliye) ürün değildir
  const ticari = tablo.satirlar.filter(ticariSatirMi);
  if (ticari.length) {
    tablo.satirlar = tablo.satirlar.filter(x => !ticari.includes(x));
    tablo.bolumler = [...(tablo.bolumler || []), { tur: 'kosullar', baslik: 'Ticari koşullar (ürün değil)', maddeler: ticari.map(t => [t.kod && t.kod !== t.ad?.split(':')[0] ? t.kod : null, t.ad, t.teknik].filter(Boolean).join(' — ').replace(/\n/g, ' ')) }];
    tablo.satirlar.forEach((x, i) => { if (/^\d+$/.test(x.sira || '')) x.sira = String(i + 1); });
  }
  const refler = [];
  for (const x of tablo.satirlar) { const t = satirTemizle(x); refler.push(...t.ref); }
  if (!tablo.satirlar.length) throw new HttpError(422, 'Belgede ürün satırı bulunamadı.');
  if (tablo.satirlar.length > 300) throw new HttpError(422, 'Bir talepte en fazla 300 kalem analiz edilebilir.');
  const eksikAdet = tablo.satirlar.filter(s => s.adet === null).length;
  if (eksikAdet) uyarilar.push(`${eksikAdet} kalemde adet okunamadı; teklife aktarmadan önce adedi elle girin.`);
  const satirlar = tablo.satirlar.map(s => ({ ...s, oneri: urunOner({ ad: s.ad || '', teknik: s.teknik || '', model: s.kod || '' }, taban, { ogrenilen: secenek.ogrenilen || [] }) }));
  const belge = belgeBilgisi({ bolumler: tablo.bolumler, satirlar: tablo.satirlar, ticari, refler });
  if (belge.orijinal?.istendi) {
    uyarilar.push(`Müşteri orijinal / birebir ürün istiyor${belge.orijinal.marka ? ` (${belge.orijinal.marka})` : ''}. Muadil sunulacaksa birebir aynılık teknik belgeyle gösterilmeli; yönetici onayı olmadan eşdeğerlik, stok veya sertifika garantisi verilmez.`);
    for (const x of satirlar) {
      x.oneri.orijinal_istendi = true; x.oneri.orijinal_marka = belge.orijinal.marka || null;
      // müşteri orijinal istiyorsa katalog kodu birebir aynı olmayan hiçbir aday "tam uyumlu" sayılmaz
      for (const c of x.oneri.adaylar) if (!c.kod_esles && c.durum === 'tam') { c.durum = 'muadil'; c.gerekce.push('Müşteri orijinal / birebir ürün istiyor: bu aday ancak yönetici onayıyla muadil olarak sunulabilir'); }
    }
  }
  if (belge.standartlar?.length) uyarilar.push(`Talepte standart / sertifika belirtilmiş: ${belge.standartlar.join(', ')}. Uygunluk belgesi yönetici teyidi olmadan garanti edilmez.`);
  if (belge.istenenler?.length) uyarilar.push(`Müşteri teklifte şu bilgileri istiyor: ${belge.istenenler.map(k => ISTEK_AD[k]).join(', ')}.`);
  return { satirlar, bolumler: tablo.bolumler, yontem: tablo.yontem, kolonlar: tablo.kolonlar || null, uyarilar, belge };
}

// Motor sonucu → veritabanı satırı alanları
export function satirKaydi(s) {
  const o = s.oneri;
  const ilk = o.adaylar[0];
  const kind = o.katalog_disi ? 'katalog_disi' : !ilk ? 'yok' : ilk.durum === 'tam' ? (ilk.kod_esles ? 'birebir' : 'tam') : ilk.durum;
  const uyar = [...o.uyarilar];
  if (s.adet === null) uyar.unshift('Adet okunamadı — elle girin');
  else if (!s.adet_kesin) uyar.unshift(`Adet belirsiz: "${s.adet_ham}"`);
  if (ilk && ilk.farkli.length) uyar.push(...ilk.farkli.map(f => `${f.ad}: talep ${f.talep}, ${ilk.kod} ${f.urun}`));
  if (ilk && ilk.eksik.some(x => x.kritik)) uyar.push(...ilk.eksik.filter(x => x.kritik).map(x => `${x.ad}: talep ${x.talep}, ${ilk.kod} için ${x.aciklama ? x.aciklama.charAt(0).toLocaleLowerCase('tr') + x.aciklama.slice(1) : 'kaynakta bilgi yok'} — teyit edin`));
  // listede gösterilecek kısa aday özeti (eski arayüz uyumu)
  const candidates = o.adaylar.map(a => ({ code: a.kod, catalog_code: a.aile_kodu, name: a.ad, img: a.gorsel, score: a.guven, durum: a.durum, type: a.kategori }));
  return {
    raw: s.ham || [s.ad, s.teknik].filter(Boolean).join(' | '),
    req_code: s.kod || o.kodlar.ic[0] || o.kodlar.dis[0] || null, req_desc: [s.ad, s.teknik].filter(Boolean).join(' · ').slice(0, 1000),
    qty: s.adet, attrs: o.talep_ozellik, candidates, suggestion: ilk && !['yok', 'katalog_disi'].includes(kind) && !(o.renk_secenek && !o.talep_ozellik.renk) ? ilk.kod : null, match_kind: kind,
    confidence: ilk ? ilk.guven : 0, warnings: [...new Set(uyar)],
    seq: s.sira, req_name: s.ad, req_tech: s.teknik, unit: s.birim, qty_raw: s.adet_ham || null, qty_certain: !!s.adet_kesin, page: s.sayfa || null, image: s.gorsel || null,
    analysis: o,
  };
}
