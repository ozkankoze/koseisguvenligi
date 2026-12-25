import { benzerlik, canvasOzellik, gorselOzellik } from './gorsel-benzerlik.js';
import { html, useState, useEffect, useRef, useMemo, api, useApi, Sayfa, Yukleniyor, Hata, Modal, Alan, Bos, I, go, toast, hataGoster, zamanYaz, onayla } from './ui.js';
import { PARA_BIRIMLERI, PARA_AD } from './hesap.js';
import { katalogYukle, katalogAra } from './katalog.js';
import { MusteriSec, MusteriFormu } from './sayfa-musteri.js';
import { OZAD, ozDeger } from './urunbilgi-ortak.js';

const TUR = { birebir: 'Birebir kod', tam: 'Tam uyumlu', muadil: 'Muadil aday', eksik: 'Eksik teknik bilgi', belirsiz: 'Emin değil', yok: 'Eşleşme yok', katalog_disi: 'Katalog dışı orijinal ürün' };
const ADAY_DURUM = { tam: ['Tam uyumlu', 'b-birebir'], muadil: ['Muadil aday', 'b-muadil'], eksik: ['Teyit gerekir', 'b-belirsiz'] };
const KARAR = { onaylandi: 'Birebir onaylandı', muadil_onaylandi: 'Muadil olarak onaylandı', manuel: 'Elle seçildi', haric: 'Teklife alınmayacak', katalog_disi: 'Katalog dışı orijinal ürün teklife alınacak (tedarikçi teyidiyle)' };
const ISTEK_AD = { nakliye: 'Nakliye / gönderi masrafı', moq: 'Minimum sipariş miktarı', islem_masrafi: 'İşlem masrafları', teslim_suresi: 'Teslim süresi', indirim: 'Temsilci / bayi indirimi', son_kullaniciya_teslim: 'Son kullanıcıya doğrudan teslimat', teknik_belge: 'Teknik bilgi / belge', birebir: 'Birebir aynı ürün teminatı' };
const KD_DURUM = { esles: ['✓', 'ok'], farkli: ['✕', 'no'], kismi: ['?', 'q'], bilinmiyor: ['?', 'q'], celiski: ['!', 'no'] };
const renk = c => c >= 85 ? 'var(--ok)' : c >= 60 ? '#c98a00' : c >= 35 ? 'var(--warn)' : 'var(--red)';
const MAX = 3.4 * 1024 * 1024;

export function Talepler() {
  const { data, error, reload } = useApi('requests');
  const [musteri, setMusteri] = useState(null);
  const [mod, setMod] = useState('dosya');
  const [txt, setTxt] = useState('');
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const inp = useRef();
  const [ocrDosya, setOcrDosya] = useState(null);
  const [kanal, setKanal] = useState(() => { try { return sessionStorage.getItem('talepKanal') || ''; } catch { return ''; } });
  const kanalSec = k => { setKanal(k); try { sessionStorage.setItem('talepKanal', k); } catch {} };
  const gonder = async (body, ocrIcin) => {
    setBusy(true);
    try { const r = await api('request.upload', { body: { ...body, customer_id: musteri?.id } }); toast('Liste analiz edildi', 'ok'); go('/talep/' + r.id); }
    catch (e) {
      // Metni olmayan (taranmış) PDF: yerel OCR öner
      if (e.status === 422 && ocrIcin && /taranmış|okunabilir metin/i.test(e.message)) setOcrDosya(ocrIcin);
      else hataGoster(e);
    } finally { setBusy(false); }
  };
  const dosya = async f => {
    if (!f) return;
    if (f.size > MAX) return toast('Dosya 3,4 MB sınırını aşıyor.', 'err');
    if (/\.(jpe?g|png|webp)$/i.test(f.name)) return setOcrDosya(f); // fotoğraf / tarama görseli
    if (!/\.(pdf|xlsx|csv|txt|tsv|xls)$/i.test(f.name)) return toast('Desteklenen dosyalar: PDF, XLSX, CSV, JPEG/PNG (OCR)', 'err');
    gonder({ filename: f.name, data: await b64Oku(f) }, /\.pdf$/i.test(f.name) ? f : null);
  };
  return html`<${Sayfa} title="Talep analizi" crumb="PDF / Excel talep listelerinden teklif">
    <div class="split">
      <div class="card"><div class="hd"><h2>Yeni talep listesi</h2><span class="sp"></span>
        <div class="seg"><button class=${mod === 'dosya' ? 'on' : ''} onClick=${() => setMod('dosya')}>Dosya</button><button class=${mod === 'metin' ? 'on' : ''} onClick=${() => setMod('metin')}>Metin yapıştır</button></div></div>
        <div class="bd frow">
          <${MusteriSec} value=${musteri} onChange=${setMusteri} />
          ${mod === 'dosya' ? html`<div class=${'drop' + (drag ? ' on' : '')} role="button" tabindex="0" aria-label="Dosya seç veya sürükle"
              onClick=${() => inp.current.click()} onKeyDown=${e => (e.key === 'Enter' || e.key === ' ') && inp.current.click()}
              onDragOver=${e => { e.preventDefault(); setDrag(true); }} onDragLeave=${() => setDrag(false)}
              onDrop=${e => { e.preventDefault(); setDrag(false); dosya(e.dataTransfer.files[0]); }}>
              ${I.talep}<b>${busy ? 'Analiz ediliyor…' : 'PDF veya Excel dosyasını bırakın ya da seçin'}</b>
              <span class="small muted">PDF, XLSX, CSV · taranmış PDF ve fotoğraflar yerel OCR ile · en fazla 3,4 MB</span>
              <input ref=${inp} type="file" hidden accept=".pdf,.xlsx,.csv,.txt,.tsv,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,image/jpeg,image/png,image/webp" onChange=${e => { dosya(e.target.files[0]); e.target.value = ''; }} />
            </div>`
          : html`<${Alan} label="Talep metni" hint="E-postadan veya mesajdan kopyalayın; her ürün ayrı satırda olsun."><textarea class="in" style="min-height:180px" value=${txt} onInput=${e => setTxt(e.target.value)}
              placeholder=${'BD-G01-RED kırmızı emniyet asma kilidi  10 adet\nKüresel vana kilidi DN50  4 adet'}></textarea></${Alan}>
            <div><button class="btn p" disabled=${busy || !txt.trim()} onClick=${() => gonder({ text: txt, title: 'Yapıştırılan talep' })}>Analiz et</button></div>`}
          ${ocrDosya && html`<${OcrModal} file=${ocrDosya} onClose=${() => setOcrDosya(null)} onGonder=${async (text, f) => {
            setOcrDosya(null); gonder({ text, ocr: true, title: f.name + ' (OCR)', filename: f.name, data: await b64Oku(f) });
          }} />`}
          <div class="small muted">Eşleştirme kural tabanlıdır (ürün kodu, ürün tipi, ölçü, malzeme, renk); harici veya ücretli yapay zekâ servisi kullanılmaz.
            Hiçbir satır onayınız olmadan teklife aktarılmaz.</div>
        </div></div>
      <div class="card"><div class="hd"><h2>Nasıl çalışır?</h2></div><div class="bd small">
        <ol style="margin:0;padding-left:18px;display:grid;gap:8px">
          <li>Dosyadaki ürün satırları, kodlar, açıklamalar ve adetler okunur.</li>
          <li><span class="badge b-birebir">Birebir kod</span> katalogdaki kodla aynı; <span class="badge b-muadil">Muadil önerisi</span> açıklamaya göre benzer ürün; <span class="badge b-belirsiz">Emin değil</span> ve <span class="badge b-yok">Eşleşme yok</span> elle seçim ister.</li>
          <li>Ölçü, malzeme, renk veya ürün tipi farkları uyarı olarak gösterilir.</li>
          <li>Onayladığınız satırlar teklife aktarılır; fiyatları teklif ekranında girersiniz.</li>
        </ol></div></div>
    </div>

    <div class="card mt"><div class="hd"><h2>Talepler</h2><span class="sp"></span>
      ${data && html`<div class="row wrap" role="group" aria-label="Kaynağa göre filtrele" data-kanal-filtre>${[['', 'Tümü', data.rows.length], ['web', 'Web sitesi', data.rows.filter(r => r.channel === 'web').length], ['panel', 'Panel', data.rows.filter(r => r.channel !== 'web').length]]
        .map(([k, l, n]) => html`<button class=${'chip' + (kanal === k ? ' on' : '')} aria-pressed=${kanal === k} onClick=${() => kanalSec(k)}>${l}<span>${n}</span></button>`)}</div>`}</div>
      ${error ? html`<div class="bd ferr">${error.message}</div>` : !data ? html`<div class="bd muted">Yükleniyor…</div>` : data.rows.filter(r => !kanal || (kanal === 'web' ? r.channel === 'web' : r.channel !== 'web')).length ? html`<div class="tbl-wrap"><table class="tbl resp">
        <thead><tr><th>Talep</th><th>Müşteri</th><th>Yüklenme</th><th class="r">Satır</th><th>Durum</th></tr></thead>
        <tbody>${data.rows.filter(r => !kanal || (kanal === 'web' ? r.channel === 'web' : r.channel !== 'web')).map(r => html`<tr class=${'click' + (r.channel === 'web' && !r.seen_at ? ' yeni' : '')} onClick=${() => go('/talep/' + r.id)}>
          <td data-l="Talep">${r.channel === 'web' && html`<span class="badge b-web">Web sitesi</span> `}${r.channel === 'web' && !r.seen_at && html`<span class="badge b-yeni">Yeni</span> `}<b>${r.title || r.filename}</b>
            ${r.ref_no ? html`<div class="small muted">Ref. <span class="num">${r.ref_no}</span>${r.dosya ? ` · ${r.dosya} dosya` : ''}</div>` : r.filename && r.title !== r.filename && html`<div class="small muted">${r.filename}</div>`}</td>
          <td data-l="Müşteri">${r.company || (r.web_firma ? html`<span>${r.web_firma}</span> <span class="small muted">(kayıtsız)</span>` : html`<span class="muted">Seçilmedi</span>`)}</td>
          <td data-l="Yüklenme">${zamanYaz(r.created_at)}</td>
          <td class="r num" data-l="Satır">${r.satir}${r.bekleyen && r.status === 'inceleniyor' ? html` <span class="badge b-revizyon">${r.bekleyen} bekliyor</span>` : ''}</td>
          <td data-l="Durum">${r.status === 'teklife_donustu' ? html`<span class="badge b-onaylandi">Teklife dönüştü</span>` : r.status === 'arsiv' ? html`<span class="badge">Arşiv</span>` : html`<span class="badge b-iletildi">İnceleniyor</span>`}</td></tr>`)}</tbody></table></div>`
      : kanal ? html`<${Bos} title=${kanal === 'web' ? 'Web sitesinden henüz talep gelmedi' : 'Panelden yüklenen talep yok'} />`
      : html`<${Bos} title="Henüz talep yok"><div>Müşteriden gelen PDF veya Excel listesini yukarıdan yükleyin.</div></${Bos}>`}
    </div>
  </${Sayfa}>`;
}

const b64Oku = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });

// Taranmış belge: tarayıcıda yerel OCR, sonuç kullanıcı kontrolünden geçmeden analize gönderilmez
function OcrModal({ file, onClose, onGonder }) {
  const [durum, setDurum] = useState('');
  const [sonuc, setSonuc] = useState(null);
  const [metin, setMetin] = useState('');
  const [kontrol, setKontrol] = useState(false);
  const [hata, setHata] = useState(null);
  const basla = async () => {
    setHata(null); setDurum('OCR hazırlanıyor…');
    try {
      const { ocrOku } = await import('./ocr.js');
      const r = await ocrOku(file, setDurum);
      setSonuc(r); setMetin(r.sayfalar.map(s => s.metin).join('\n')); setDurum('');
    } catch (e) { setHata(e.message || 'OCR çalıştırılamadı'); setDurum(''); }
  };
  const guven = sonuc ? Math.round(sonuc.sayfalar.reduce((a, s) => a + s.guven, 0) / sonuc.sayfalar.length) : 0;
  return html`<${Modal} wide title=${`Yerel OCR · ${file.name}`} onClose=${onClose}
    footer=${sonuc ? html`<label class="chk" style="margin-right:auto"><input type="checkbox" checked=${kontrol} onChange=${e => setKontrol(e.target.checked)} data-ocr-kontrol /> Okunan metni belgeyle karşılaştırdım ve düzelttim</label>
      <button class="btn" onClick=${onClose}>Vazgeç</button><button class="btn p" disabled=${!kontrol || !metin.trim()} onClick=${() => onGonder(metin, file)}>Analize gönder</button>`
      : html`<button class="btn" onClick=${onClose}>Vazgeç</button><button class="btn p" disabled=${!!durum} onClick=${basla}>${durum ? 'Okunuyor…' : 'Yerel OCR ile oku'}</button>`}>
    ${!sonuc ? html`<div class="frow">
      <p style="margin:0">Bu belgede seçilebilir metin yok (taranmış PDF veya fotoğraf). Metin, ücretli veya harici bir servis kullanılmadan <b>bu tarayıcıda</b> okunabilir.</p>
      <ul class="small muted" style="margin:0;padding-left:18px"><li>İlk kullanımda OCR dosyaları (~6 MB) bir kez indirilir; sonraki kullanımlar daha hızlıdır.</li>
        <li>En fazla ${MAKS_OCR} sayfa okunur. Kodlar ve adetler yanlış okunabilir; sonuç kesin veri sayılmaz.</li>
        <li>Okunan metni belgeyle karşılaştırıp düzelttikten sonra analize gönderirsiniz; tüm satırlar ayrıca tek tek onay ister.</li></ul>
      ${durum && html`<div class="tag-ro">${I.gecmis}<span data-ocr-durum>${durum}</span></div>`}
      ${hata && html`<div class="ferr">${hata}</div>`}
    </div>` : html`<div class="ocr">
      <div class="ocr-img">${sonuc.sayfalar.map((s, i) => html`<img src=${s.gorsel} alt=${`Sayfa ${i + 1}`} />`)}</div>
      <div class="frow">
        <div class=${'tag-ro' + (guven >= 80 ? ' ok' : '')}>${I.uyari}<span>Ortalama okuma güveni %${guven}. ${guven < 80 ? 'Düşük güven: kodları ve adetleri özellikle kontrol edin.' : 'Yine de kodları ve adetleri kontrol edin.'}${sonuc.atlanan ? ` ${sonuc.atlanan} sayfa okunmadı.` : ''}</span></div>
        <${Alan} label="Okunan metin (düzenleyebilirsiniz)" hint="Her ürün ayrı satırda olsun; gereksiz satırları silin."><textarea class="in mono" style="min-height:340px" value=${metin} onInput=${e => setMetin(e.target.value)} data-ocr-metin></textarea></${Alan}>
      </div></div>`}
  </${Modal}>`;
}
const MAKS_OCR = 10;

function KatalogSecici({ onSec, onClose, baslangic }) {
  const [kat, setKat] = useState(null);
  const [q, setQ] = useState(baslangic || '');
  useEffect(() => { katalogYukle().then(setKat); }, []);
  const res = useMemo(() => kat ? katalogAra(kat, q, 30) : [], [kat, q]);
  return html`<${Modal} title="Katalogdan ürün seç" onClose=${onClose}>
    <div class="search" style="max-width:none">${I.ara}<input class="in" placeholder="Ürün kodu veya adı" value=${q} onInput=${e => setQ(e.target.value)} /></div>
    <div class="cands">${res.map(e => html`<div class="cand" onClick=${() => onSec(e.code)} role="button" tabindex="0" onKeyDown=${ev => ev.key === 'Enter' && onSec(e.code)}>
      <span></span><img src=${e.img} alt="" loading="lazy" /><div style="min-width:0"><span class="code">${e.code}</span><div class="small">${e.name}</div><div class="small muted">${e.cat}</div></div><span class="btn s">Seç</span></div>`)}
      ${q && kat && !res.length && html`<div class="muted small">Sonuç yok.</div>`}</div>
  </${Modal}>`;
}

// PDF'teki talep satırı görselini asıl belgeden kırparak göster (tarayıcıda pdf.js)
const pdfOnbellek = new Map();
function PdfKirp({ reqId, g, onHazir }) {
  const ref = useRef();
  const [hata, setHata] = useState(false);
  useEffect(() => {
    let iptal = false;
    (async () => {
      try {
        let doc = pdfOnbellek.get(reqId);
        if (!doc) {
          doc = (async () => {
            const pdfjs = await import('../vendor/pdf.min.mjs');
            pdfjs.GlobalWorkerOptions.workerSrc = '/yonetim/vendor/pdf.worker.min.mjs';
            const buf = await (await fetch(`/api/admin/?r=request.file&id=${reqId}&onizleme=1`, { credentials: 'same-origin' })).arrayBuffer();
            return pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
          })();
          pdfOnbellek.set(reqId, doc);
        }
        const d = await doc;
        const page = await d.getPage(g.sayfa);
        const olcek = 3;
        const vp = page.getViewport({ scale: olcek });
        const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        if (iptal || !ref.current) return;
        const pad = 2, x = (g.x0 - pad) * olcek, y = (vp.height / olcek - g.y1 - pad) * olcek, w = (g.x1 - g.x0 + pad * 2) * olcek, h = (g.y1 - g.y0 + pad * 2) * olcek;
        const k = ref.current; k.width = w; k.height = h;
        k.getContext('2d').drawImage(c, x, y, w, h, 0, 0, w, h);
        onHazir?.(k);
      } catch { if (!iptal) setHata(true); }
    })();
    return () => { iptal = true; };
  }, [reqId, g?.sayfa, g?.x0, g?.y0]);
  if (hata) return html`<div class="th no">Görsel okunamadı</div>`;
  return html`<canvas class="kirp" ref=${ref} aria-label="Talepteki ürün görseli"></canvas>`;
}

const ozYaz = (o) => Object.values(o || {});
function OzellikTablosu({ a }) {
  const satir = (x, d) => html`<tr class=${d}><td>${x.ad}${x.kritik && html` <span class="kr" title="Kritik özellik">kritik</span>`}</td><td>${x.talep}</td><td>${x.urun}${x.kaynak && html`<div class="kay">${x.kaynak}</div>`}</td>
    <td class="ic-d">${d === 'ok' ? '✓' : d === 'no' ? '✕' : '?'}</td></tr>`;
  return html`<table class="oztab"><thead><tr><th>Özellik</th><th>Talep</th><th>Katalog ürünü</th><th></th></tr></thead><tbody>
    ${a.eslesen.map(x => satir(x, 'ok'))}${a.farkli.map(x => satir(x, 'no'))}${a.eksik.map(x => satir({ ...x, urun: x.aciklama ? `${x.urun} — ${x.aciklama}` : x.urun }, 'q'))}
    ${!a.eslesen.length && !a.farkli.length && !a.eksik.length && html`<tr><td colspan="4" class="muted">Talepte karşılaştırılabilir teknik özellik yok; öneri yalnızca ürün tipine dayanıyor.</td></tr>`}
  </tbody></table>`;
}

function Satir({ l, r, kilit, onKarar }) {
  const an = l.analysis;
  const adaylar = an?.adaylar || [];
  const [sec, setSec] = useState(l.chosen_code || l.suggestion || (an?.renk_secenek ? null : adaylar[0]?.kod) || null);
  const [qty, setQty] = useState(l.qty != null ? String(Number(l.qty)).replace('.', ',') : '');
  const [kat, setKat] = useState(false);
  const [kontrol, setKontrol] = useState(false);
  const karari = l.decision !== 'bekliyor';
  const a = adaylar.find(x => x.kod === sec) || null;
  const uyumluOnay = a && a.kod === l.suggestion && ['birebir', 'tam'].includes(l.match_kind);
  const farkVar = a && (a.farkli.length || a.eksik.some(x => x.kritik));
  const karar = (decision, code) => {
    const q = qty.replace(',', '.').trim();
    if (decision !== 'bekliyor' && decision !== 'haric' && !q) { toast('Önce adedi girin (belgeden okunamadı).', 'err'); return; }
    onKarar(l, { decision, code: code || sec, qty: q || null });
  };
  const talepOz = ozYaz(an?.talep_ozellik);
  // görsel benzerlik: yalnızca yardımcı bilgi (teknik karar değildir)
  const [kirp, setKirp] = useState(null);
  const [gb, setGb] = useState({});
  useEffect(() => {
    if (!kirp || !adaylar.length) return;
    let iptal = false;
    (async () => {
      const t = canvasOzellik(kirp); if (!t || t.doluluk < 0.03) return;
      const out = {};
      for (const c of adaylar.slice(0, 12)) { const o = await gorselOzellik(c.gorsel); const b = benzerlik(t, o); if (b !== null) out[c.kod] = b; }
      if (!iptal) setGb(out);
    })();
    return () => { iptal = true; };
  }, [kirp, adaylar.length]);
  const gbEn = Object.entries(gb).sort((x, y) => y[1] - x[1])[0];
  return html`<div class=${'ln2' + (karari ? ' karar' : '')} id=${'satir-' + l.position}>
    <div class="lnh">
      <span class="no">${l.seq || l.position}</span>
      <span class=${'badge b-' + (l.match_kind === 'tam' ? 'birebir' : l.match_kind === 'eksik' ? 'belirsiz' : l.match_kind === 'katalog_disi' ? 'muadil' : l.match_kind)}>${TUR[l.match_kind]}</span>
      ${an?.aile_ad && html`<span class="small muted">${an.aile_ad}</span>`}
      ${a && html`<span class="small" title="Talepte belirtilen teknik özelliklerden kaçı bu üründe kaynakla doğrulandı">${a.dogrulanan}/${a.talep_ozellik_sayisi} özellik doğrulandı</span>`}
      ${l.page && html`<span class="small muted">PDF s. ${l.page}</span>`}
      <span class="sp"></span>
      <label class="f adet"><span>Adet${l.unit && !/^adet$/i.test(l.unit) ? ` (${l.unit})` : ''}</span><input class=${'in num' + (!l.qty_certain ? ' uyar' : '')} inputmode="decimal" disabled=${kilit || karari} value=${qty} placeholder="Girin" onInput=${e => setQty(e.target.value)} /></label>
    </div>
    <div class="lng">
      <section class="tlp">
        <h4>Müşteri talebi</h4>
        <div class="row" style="gap:10px;align-items:flex-start">
          ${l.image && r.mime === 'application/pdf' && html`<${PdfKirp} reqId=${r.id} g=${l.image} onHazir=${setKirp} />`}
          <div style="min-width:0;flex:1">
            ${l.req_name && html`<div class="nm">${l.req_name}</div>`}
            ${l.req_tech && html`<div class="tk">${l.req_tech}</div>`}
            ${!l.req_name && !l.req_tech && html`<div class="tk">${l.raw}</div>`}
            ${l.qty_raw && html`<div class="small muted">Belgedeki adet: "${l.qty_raw}"</div>`}
          </div>
        </div>
        ${talepOz.length > 0 && html`<div class="ozc">${Object.entries(an.talep_ozellik).map(([k, v]) => html`<span class="oz" title=${v.kaynak?.[0]?.ham || ''}>${OZAD[k] || k}: <b>${ozDeger(k, v)}</b></span>`)}</div>`}
        ${an?.kodlar?.dis?.length > 0 && html`<div class="small muted">Harici model kodu: ${an.kodlar.dis.map(k => html`<span class="code">${k}</span> `)}</div>`}
      </section>
      <section class="onr">
        ${an?.katalog_disi && html`<div class="kdisi" data-katalog-disi>
          <h4>Katalog dışı orijinal ürün</h4>
          <div><span class="code">${an.katalog_disi.kod}</span> <b>${an.orijinal_marka || 'BOSHI / BOZZYS'}</b> · ${an.katalog_disi.baslik}</div>
          <div class="small muted">Sitemizde ayrı ürün sayfası yok. ${an.katalog_disi.kaynaklar.map(k => html`<a href=${k.url} target="_blank" rel="noopener" style="margin-right:8px">${k.tur}</a>`)}</div>
          ${an.katalog_disi.karsilastirma?.length > 0 && html`<table class="oztab"><thead><tr><th>Özellik</th><th>Talep</th><th>Üretici bilgisi</th><th></th></tr></thead><tbody>
            ${an.katalog_disi.karsilastirma.map(x => html`<tr class=${KD_DURUM[x.durum]?.[1] || 'q'}><td>${x.ad}</td><td>${x.talep}</td><td>${x.urun}${x.kaynak && html`<div class="kay">${x.kaynak}</div>`}</td><td class="ic-d">${KD_DURUM[x.durum]?.[0] || '?'}</td></tr>`)}</tbody></table>`}
          ${an.katalog_disi.surum_farki?.length > 0 && html`<div class="small" style="color:var(--warn);margin-top:6px">${an.katalog_disi.surum_farki.map(f => html`<div>Üretici bilgisi farklı — ${OZAD[f.ozellik] || f.ozellik}: 2015 kataloğu ${f.eski}, güncel web ${f.guncel}</div>`)}</div>`}
          <div class="small muted" style="margin-top:6px">Fiyat, stok, teslim süresi ve sertifika tedarikçiden teyit edilmeden teklif verilmez. Aşağıdaki katalog ürünleri yalnızca muadil adayıdır.</div>
        </div>`}
        <h4>${an?.katalog_disi ? 'Katalogdaki muadil adaylar' : 'Önerilen katalog ürünü'}</h4>
        ${a ? html`<div class="row" style="gap:10px;align-items:flex-start">
            <img class="kimg" src=${a.gorsel} alt="" loading="lazy" />
            <div style="min-width:0;flex:1"><span class="code">${a.kod}</span> <span class=${'badge ' + ADAY_DURUM[a.durum][1]}>${ADAY_DURUM[a.durum][0]}</span>
              <div class="nm">${a.ad}</div>
              <div class="small muted">${a.kategori} · <a href=${a.kaynak} target="_blank" rel="noopener">ürün sayfası</a>${gb[a.kod] != null && html` · <span title="Talepteki görsel ile katalog görselinin renk ve biçim benzerliği. Yardımcı bilgidir; teknik uyumluluk kararı vermez." data-gb>Görsel benzerlik %${gb[a.kod]}</span>`}</div>
              ${gbEn && gbEn[0] !== a.kod && gbEn[1] - (gb[a.kod] ?? 0) >= 15 && html`<div class="small" style="color:var(--warn)">Görsel olarak en benzer aday ${gbEn[0]} (%${gbEn[1]}) — yalnızca ipucu; teknik özellikleri kontrol edin.</div>`}
              <ul class="ger">${a.gerekce.map(g => html`<li>${g}</li>`)}</ul></div></div>
          <${OzellikTablosu} a=${a} />
          ${a.talepte_yok?.length > 0 && html`<div class="small" style="color:var(--warn);margin-top:6px">Talepte belirtilmemiş: ${a.talepte_yok.join(', ')}</div>`}
          ${a.celiski?.length > 0 && html`<div class="small" style="color:var(--warn)">Kaynakta çelişki: ${a.celiski.map(c => c.aciklama).join('; ')}</div>`}`
        : html`<div class="muted small">${adaylar.length ? 'Aday seçin.' : 'Katalogda teknik olarak uygun aday bulunamadı. Katalogdan elle seçebilirsiniz.'}</div>`}
      </section>
    </div>
    ${l.warnings.length > 0 && html`<div class="lnw">${l.warnings.map(w => html`<div class="warn">${I.uyari}<span>${w}</span></div>`)}</div>`}
    ${!karari && adaylar.length > 1 && html`<details class="dig"><summary>Diğer adaylar (${an.aday_sayisi - 1 > adaylar.length - 1 ? `${adaylar.length - 1} / ${an.aday_sayisi - 1}` : adaylar.length - 1})</summary>
      <div class="cands">${adaylar.map(c => html`<label class=${'cand' + (sec === c.kod ? ' on' : '')}>
        <input type="radio" name=${'c' + l.id} checked=${sec === c.kod} onChange=${() => { setSec(c.kod); setKontrol(false); }} />
        <img src=${c.gorsel} alt="" loading="lazy" />
        <div style="min-width:0"><span class="code">${c.kod}</span> <span class=${'badge ' + ADAY_DURUM[c.durum][1]}>${ADAY_DURUM[c.durum][0]}</span>${c.ogrenilen && html` <span class="pill" title=${`Daha önce "${c.ogrenilen.ifade}" talebinde seçildi`}>öğrenilen</span>`}${an.esdeger?.includes(c.kod) && html` <span class="pill" title="Talepteki özellikleri ilk öneriyle aynı ölçüde karşılıyor">eşdeğer</span>`} <span class="small">${c.ad}</span>
          <div class="small muted">${gb[c.kod] != null ? `görsel %${gb[c.kod]} · ` : ''}${c.dogrulanan}/${c.talep_ozellik_sayisi} doğrulandı${c.farkli.length ? ` · farklı: ${c.farkli.map(x => x.ad.toLocaleLowerCase('tr')).join(', ')}` : ''}${c.eksik.length ? ` · teyit: ${c.eksik.map(x => x.ad.toLocaleLowerCase('tr')).join(', ')}` : ''}</div></div></label>`)}</div></details>`}
    ${!karari && an?.elenen_sayisi > 0 && html`<details class="dig"><summary>Teknik olarak elenen adaylar (${an.elenen_sayisi})</summary>
      <ul class="elen">${an.elenen.map(e => html`<li><span class="code">${e.kod}</span> ${e.ad} — <span class="muted">${e.neden}</span></li>`)}</ul>
      ${an.elenen_sayisi > an.elenen.length && html`<div class="small muted">İlk ${an.elenen.length} tanesi gösteriliyor.</div>`}</details>`}
    <div class="lnf">
      ${karari ? html`<div class=${'decided' + (l.decision === 'haric' ? ' x' : '')}>${l.decision === 'haric' ? I.x : I.tamam}
          <span style="flex:1">${KARAR[l.decision]}${l.chosen_code ? html`: <span class="code">${l.chosen_code}</span>` : ''}${l.qty ? ` · ${String(Number(l.qty)).replace('.', ',')} ${l.unit || 'adet'}` : ''}</span>
          ${!kilit && html`<button class="btn s" onClick=${() => karar('bekliyor')}>Geri al</button>`}</div>`
      : !kilit && html`<div class="btns">
          ${uyumluOnay && html`<button class="btn ok s" onClick=${() => karar('onaylandi', l.suggestion)}>${I.tamam} ${l.match_kind === 'birebir' ? 'Birebir onayla' : 'Uyumlu olarak onayla'}</button>`}
          ${a && !uyumluOnay && html`${(farkVar || an?.orijinal_istendi) && html`<label class="chk small"><input type="checkbox" checked=${kontrol} onChange=${e => setKontrol(e.target.checked)} /> ${an?.orijinal_istendi && !a.kod_esles ? 'Müşteri orijinal ürün istiyor; bu kalemi teklifte açıkça MUADİL olarak sunacağım' : 'Farkları ve eksikleri kontrol ettim'}</label>`}
            <button class="btn s mu" disabled=${(farkVar || (an?.orijinal_istendi && !a.kod_esles)) && !kontrol} onClick=${() => karar('muadil_onaylandi')}>Muadil olarak onayla</button>`}
          ${an?.katalog_disi && html`<button class="btn s" title="Yönetici kararı: sitemizde olmayan orijinal ürünü teklife al" onClick=${() => karar('katalog_disi', an.katalog_disi.kod)}>Orijinal ürünü teklife al (${an.katalog_disi.kod})</button>`}
          <button class="btn s" onClick=${() => setKat(true)}>${I.ara} Katalogdan seç</button>
          <button class="btn g s" onClick=${() => karar('haric')}>Teklife alma</button>
        </div>`}
    </div>
    ${kat && html`<${KatalogSecici} baslangic=${l.req_code || ''} onClose=${() => setKat(false)} onSec=${code => { setKat(false); setSec(code); karar('manuel', code); }} />`}
  </div>`;
}

// Talep belgesinden okunan ürün dışı bilgiler
function BelgeBilgisi({ b }) {
  const sat = (l, v) => v ? html`<dt>${l}</dt><dd>${v}</dd>` : null;
  return html`<div class="card" data-belge><div class="hd"><h2>Talep bilgileri</h2></div><div class="bd small">
    <dl class="dl">${sat('Talep no', b.talep_no && html`<b>${b.talep_no}</b>`)}${sat('Firma', b.firma)}${sat('Unvan', b.unvan)}${sat('Tarih', b.tarih)}${sat('Temsilci', b.temsilci)}${sat('E-posta', b.eposta)}${sat('Telefon', b.telefon)}${sat('Yanıt süresi', b.yanit_suresi && html`<span style="color:var(--warn)">${b.yanit_suresi}</span>`)}</dl>
    ${b.orijinal?.istendi && html`<div class="warn" style="margin-top:8px">${I.uyari}<span><b>Yalnızca orijinal / birebir ürün${b.orijinal.marka ? ` (${b.orijinal.marka})` : ''}.</b> ${b.orijinal.gerekce.join('; ')}. Muadil, eşdeğerlik, stok ve sertifika için yönetici onayı gerekir.</span></div>`}
    ${b.standartlar?.length > 0 && html`<div style="margin-top:6px">İstenen standart: ${b.standartlar.join(', ')} <span class="muted">(belge teyidi gerekir)</span></div>`}
    ${b.istenenler?.length > 0 && html`<div style="margin-top:6px"><b>Müşterinin teklifte istediği bilgiler:</b><ul style="margin:4px 0 0;padding-left:18px">${b.istenenler.map(k => html`<li>${ISTEK_AD[k] || k}</li>`)}</ul></div>`}
  </div></div>`;
}

const BOYUT = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const TUR_AD = { pdf: 'PDF', xlsx: 'Excel', csv: 'CSV', jpg: 'Görsel', png: 'Görsel', webp: 'Görsel' };
const ekUrl = (f, ek = '') => '/api/admin/?r=request.attachment&id=' + f.id + ek;

// Web sitesinden gelen talep: iletişim bilgileri, ekler, müşteri kaydı. Müşteriye hiçbir şey otomatik gönderilmez.
function WebTalepKart({ r, kilit, onMusteri }) {
  const c = r.contact || {};
  const [form, setForm] = useState(false);
  const es = c.eslesen_musteri;
  const tel = String(c.telefon || '').replace(/[^\d+]/g, '');
  return html`<div class="card" data-web-talep><div class="hd"><h2>Web sitesi talebi</h2><span class="sp"></span><span class="badge b-web">Ref. ${r.ref_no}</span></div><div class="bd small frow">
    <dl class="dl">
      <dt>Firma</dt><dd><b>${c.firma}</b></dd>
      <dt>Yetkili</dt><dd>${c.yetkili}</dd>
      <dt>Telefon</dt><dd><a href=${'tel:' + tel}>${c.telefon}</a></dd>
      <dt>E-posta</dt><dd><a href=${'mailto:' + c.eposta}>${c.eposta}</a></dd>
      <dt>Gönderim</dt><dd>${zamanYaz(r.created_at)}</dd>
      <dt>KVKK</dt><dd>${c.kvkk_onay ? html`<span style="color:var(--ok)">Aydınlatma metni okundu</span> <span class="muted">(${zamanYaz(c.kvkk_onay)})</span>` : '—'}${c.acik_riza ? html`<div>Açık rıza verildi (${zamanYaz(c.acik_riza)})</div>` : ''}</dd>
    </dl>
    ${c.aciklama && html`<div><span class="lbl">Müşteri açıklaması</span><div class="not-kutu">${c.aciklama}</div></div>`}
    ${!kilit && !r.customer_id && html`
      ${es && html`<div class="tag-ro">${I.uyari}<span>Bu iletişim bilgileri kayıtlı <b>${es.company}</b> müşterisiyle eşleşiyor (${es.neden}). Doğruysa bağlayın.</span></div>
        <button class="btn" onClick=${() => onMusteri({ id: es.id, company: es.company })}>${I.tamam} ${es.company} ile eşleştir</button>`}
      <button class="btn" onClick=${() => setForm(true)}>${I.arti} Yeni müşteri olarak kaydet</button>`}
    <span class="muted">Fiyat, muadil ürün veya stok bilgisi müşteriye yalnızca siz teklif hazırlayıp gönderdiğinizde iletilir.</span>
    ${form && html`<${MusteriFormu} ilk=${{ company: c.firma, contact: c.yetkili, phone: c.telefon, email: c.eposta, notes: `Web sitesi teklif talebi ${r.ref_no}` }}
      onClose=${() => setForm(false)} onSaved=${m => { setForm(false); onMusteri(m); }} />`}
  </div></div>`;
}

function EkDosyalar({ files }) {
  return html`<div class="card" data-ekler><div class="hd"><h2>Yüklenen dosyalar (${files.length})</h2></div><div class="bd ek-liste">
    ${files.map(f => html`<div class="ek">
      ${['jpg', 'png', 'webp'].includes(f.kind) ? html`<a href=${ekUrl(f)} target="_blank" rel="noopener" class="ek-gorsel"><img src=${ekUrl(f, '&onizleme=1')} alt=${f.filename} loading="lazy" /></a>`
        : html`<span class="ek-ikon">${TUR_AD[f.kind]}</span>`}
      <div class="ek-ad"><b title=${f.filename}>${f.filename}</b>
        <span class="small muted">${TUR_AD[f.kind]} · ${BOYUT(f.size)}${f.lines ? ` · ${f.lines} satır okundu` : ''}</span>
        ${f.note && html`<span class="small" style="color:var(--warn)">${f.note}</span>`}</div>
      <div class="row">${f.kind !== 'xlsx' && f.kind !== 'csv' && html`<a class="btn sm" href=${ekUrl(f)} target="_blank" rel="noopener">Aç</a>`}<a class="btn sm" href=${ekUrl(f, '&indir=1')}>${I.indir}</a></div>
    </div>`)}
  </div></div>`;
}

export function TalepSayfasi({ id }) {
  const { data: r, error, reload, setData } = useApi('request', { id });
  const [para, setPara] = useState('TRY');
  const [busy, setBusy] = useState(false);
  const [filtre, setFiltre] = useState('');
  useEffect(() => { api('settings').then(a => setPara(a.teklif.para || 'TRY')).catch(() => {}); }, []);
  if (error) return html`<${Sayfa} title="Talep"><${Hata} e=${error} retry=${reload} /></${Sayfa}>`;
  if (!r) return html`<${Sayfa} title="Talep"><${Yukleniyor} /></${Sayfa}>`;
  const kilit = r.status !== 'inceleniyor';
  const say = (...k) => r.lines.filter(l => k.includes(l.match_kind)).length;
  const onayli = r.lines.filter(l => ['onaylandi', 'muadil_onaylandi', 'manuel'].includes(l.decision)).length;
  const bekleyen = r.lines.filter(l => l.decision === 'bekliyor').length;
  const topluAday = r.lines.filter(l => l.decision === 'bekliyor' && l.match_kind === 'birebir' && !l.warnings.length).length;
  const karar = async (l, body) => {
    try { const n = await api('request.line', { body: { line_id: l.id, ...body } }); setData(d => ({ ...d, lines: d.lines.map(x => x.id === n.id ? n : x) })); }
    catch (e) { hataGoster(e); }
  };
  const toplu = async () => { try { const x = await api('request.approveExact', { body: { id: r.id } }); toast(`${x.approved} satır onaylandı`, 'ok'); reload(); } catch (e) { hataGoster(e); } };
  const musteri = async c => { try { await api('request.update', { body: { id: r.id, customer_id: c?.id } }); reload(); } catch (e) { hataGoster(e); } };
  const donustur = async () => {
    if (bekleyen && !await onayla({ title: 'Teklife dönüştür', text: `${bekleyen} satır henüz karara bağlanmadı ve teklife AKTARILMAYACAK.\nYalnızca onayladığınız ${onayli} satır aktarılacak. Devam edilsin mi?`, ok: 'Devam et' })) return;
    setBusy(true);
    try { const x = await api('request.toQuote', { body: { id: r.id, currency: para } }); toast(`${x.aktarilan} kalem teklife aktarıldı`, 'ok'); go('/teklif/' + x.quote_id); }
    catch (e) { hataGoster(e); } finally { setBusy(false); }
  };
  const GRUP = { tam: ['birebir', 'tam'], muadil: ['muadil'], eksik: ['eksik', 'belirsiz'], yok: ['yok'], kd: ['katalog_disi'] };
  const lines = r.lines.filter(l => !filtre || (filtre === 'bekliyor' ? l.decision === 'bekliyor' : GRUP[filtre].includes(l.match_kind)));
  const adetToplam = r.lines.reduce((a, l) => a + (Number(l.qty) || 0), 0);
  const adetsiz = r.lines.filter(l => l.qty == null).length;
  return html`<${Sayfa} title=${r.title || r.filename || 'Talep'} crumb=${html`<a href="#/talepler">Talep analizi</a> · ${zamanYaz(r.created_at)}`}
    actions=${html`${r.has_file && r.channel !== 'web' && html`<a class="btn" href=${'/api/admin/?r=request.file&id=' + r.id}>${I.indir} Orijinal dosya</a>`}
      ${r.quote_id && html`<a class="btn d" href=${'#/teklif/' + r.quote_id}>${I.teklif} Teklife git</a>`}`}>
    ${r.ocr && html`<div class="tag-ro">${I.uyari}<span>Bu liste taranmış belgeden <b>yerel OCR</b> ile okundu. Kodlar ve adetler yanlış okunmuş olabilir; her satırı asıl belgeyle karşılaştırıp tek tek onaylayın. Toplu onay kapalıdır.</span></div>`}
    <div class="split">
      <div>
        <div class="row wrap mb">
          ${[['', `Tümü (${r.lines.length})`], ['bekliyor', `Karar bekleyen (${bekleyen})`], ['tam', `Tam uyumlu (${say('birebir', 'tam')})`], ['muadil', `Muadil (${say('muadil')})`], ['eksik', `Eksik bilgi (${say('eksik', 'belirsiz')})`], ['yok', `Eşleşme yok (${say('yok')})`], ...(say('katalog_disi') ? [['kd', `Katalog dışı orijinal (${say('katalog_disi')})`]] : [])]
            .map(([k, l]) => html`<button class=${'chip' + (filtre === k ? ' on' : '')} onClick=${() => setFiltre(k)}>${l}</button>`)}
        </div>
        ${(r.notes || []).map(n => html`<div class="tag-ro">${I.uyari}<span>${n}</span></div>`)}
        ${lines.map(l => html`<${Satir} key=${l.id + l.decision} l=${l} r=${r} kilit=${kilit} onKarar=${karar} />`)}
        ${!lines.length && html`<div class="card"><${Bos} title="Bu filtrede satır yok" /></div>`}
      </div>
      <div class="stick">
        ${r.channel === 'web' && html`<${WebTalepKart} r=${r} kilit=${kilit} onMusteri=${musteri} />`}
        ${r.files?.length > 0 && html`<${EkDosyalar} files=${r.files} />`}
        ${r.doc_info && Object.keys(r.doc_info).length > 0 && html`<${BelgeBilgisi} b=${r.doc_info} />`}
        <div class="card"><div class="hd"><h2>Özet</h2></div><div class="bd frow">
          ${kilit ? html`<div><span class="lbl">Müşteri</span><div><b>${r.company}</b></div></div>` : html`<${MusteriSec} value=${r.customer_id ? { id: r.customer_id, company: r.company } : null} onChange=${musteri} />`}
          <dl class="dl"><dt>Okuma yöntemi</dt><dd>${r.method || '—'}</dd><dt>Kalem</dt><dd>${r.lines.length}</dd><dt>Toplam adet</dt><dd>${String(adetToplam).replace('.', ',')}${adetsiz ? html` <span style="color:var(--warn)">(${adetsiz} kalem adetsiz)</span>` : ''}</dd>
            <dt>Tam uyumlu</dt><dd>${say('birebir', 'tam')}</dd><dt>Muadil aday</dt><dd>${say('muadil')}</dd>
            <dt>Eksik bilgi / yok</dt><dd>${say('eksik', 'belirsiz') + say('yok')}</dd><dt>Onaylanan</dt><dd style="color:var(--ok)">${onayli}</dd><dt>Karar bekleyen</dt><dd style=${bekleyen ? 'color:var(--warn)' : ''}>${bekleyen}</dd></dl>
          ${!kilit && html`
            <button class="btn ok" disabled=${!topluAday} onClick=${toplu}>${I.tamam} Uyarısız ${topluAday} birebir kod eşleşmesini onayla</button>
            <div class="hr" style="margin:4px 0"></div>
            <div class="f"><span>Teklif para birimi</span><div class="seg">${PARA_BIRIMLERI.map(p => html`<button class=${para === p ? 'on' : ''} onClick=${() => setPara(p)}>${PARA_AD[p]}</button>`)}</div></div>
            <button class="btn p" disabled=${busy || !onayli || !r.customer_id} onClick=${donustur}>${I.teklif} ${onayli} onaylı satırla teklif oluştur</button>
            ${!r.customer_id && html`<span class="small" style="color:var(--warn)">Teklif oluşturmak için müşteri seçin.</span>`}
            <span class="small muted">Onaylanmamış satırlar teklife aktarılmaz. Muadil satırlar teklifte "Muadil öneri" olarak işaretlenir.</span>`}
          ${kilit && r.status === 'teklife_donustu' && html`<span class="small muted">Bu talep teklife dönüştürüldü; satırlar kilitlendi.</span>`}
        </div></div>
        ${(r.sections || []).filter(b => b.tur !== 'giris').map(b => html`<div class="card"><div class="hd"><h2>${b.baslik}</h2></div><div class="bd small">
          <p class="muted" style="margin-top:0">Ürün olarak analiz edilmedi; teklif koşullarını hazırlarken dikkate alın.</p>
          <ul style="margin:0;padding-left:18px;display:grid;gap:4px">${(b.maddeler || []).map(m => html`<li>${m.replace(/^[•·*\-–]\s*/, '')}</li>`)}</ul></div></div>`)}
        ${(r.sections || []).filter(b => b.tur === 'giris').map(b => html`<details class="card dig" style="padding:12px 16px"><summary>Belge başlığı ve giriş metni</summary><pre class="small" style="white-space:pre-wrap;margin:8px 0 0">${b.metin}</pre></details>`)}
      </div>
    </div>
  </${Sayfa}>`;
}
