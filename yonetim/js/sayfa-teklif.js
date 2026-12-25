import {
  html, useState, useEffect, useRef, useMemo, useCallback, api, useApi, Sayfa, Yukleniyor, Hata, Durum, Modal, Alan, Bos, I, go, toast, hataGoster,
  tarihYaz, zamanYaz, bugunISO, TarihGirdi, gorselUrl, norm, gunEkle, debounce, panoyaKopyala, dosyaIndir, onayla, hashQuery,
} from './ui.js';
import { hesapla, fiyatsizKalemler, paraYaz, fiyatYaz, olcekli, DURUMLAR, DURUM_AD, PARA_BIRIMLERI, PARA_AD, STOK, STOK_AD, STOK_TEYITLI } from './hesap.js';
import { katalogYukle, katalogAra, kodBul as katalogKod } from './katalog.js';
import { teklifPdfBlob, pdfSayfalariCiz, pdfDosyaAdi, mesajMetinleri } from './pdf.js';
import { MusteriFormu, MusteriSec } from './sayfa-musteri.js';
import Sortable from '../vendor/sortable.mjs';

let ayarCache = null;
export const ayarGetir = async (yenile) => { if (!ayarCache || yenile) ayarCache = await api('settings'); return ayarCache; };
export const ayarSifirla = () => { ayarCache = null; };
const etiket = t => t.revision ? `${t.number}-R${t.revision}` : t.number;

// ---------------- Liste ----------------
export function Teklifler() {
  const hq = hashQuery();
  const [f, setF] = useState({ q: '', status: hq.get('d') || '', currency: '' });
  const [qd, setQd] = useState('');
  const setQ = useMemo(() => debounce(v => setQd(v), 250), []);
  const { loading, data, error, reload } = useApi('quotes', { q: qd, status: f.status, currency: f.currency });
  const chips = [['', 'Tümü'], ['bekleyen', 'Bekleyen'], ...DURUMLAR];
  return html`<${Sayfa} title="Teklifler" actions=${html`<a class="btn p" href="#/teklif/yeni">${I.arti} Yeni teklif</a>`}>
    <div class="bar">
      <div class="search">${I.ara}<input class="in" type="search" placeholder="Teklif no, firma veya ürün kodu" aria-label="Teklif ara"
        value=${f.q} onInput=${e => { setF({ ...f, q: e.target.value }); setQ(e.target.value); }} /></div>
      <select class="in" style="width:auto" aria-label="Para birimi" value=${f.currency} onChange=${e => setF({ ...f, currency: e.target.value })}>
        <option value="">Tüm para birimleri</option>${PARA_BIRIMLERI.map(p => html`<option value=${p}>${PARA_AD[p]}</option>`)}</select>
    </div>
    <div class="chips mb">${chips.map(([k, l]) => html`<button type="button" class=${'chip' + (f.status === k ? ' on' : '')} onClick=${() => setF({ ...f, status: k })}>${l}</button>`)}</div>
    ${error ? html`<${Hata} e=${error} retry=${reload} />` : !data ? html`<${Yukleniyor} />` : html`<div class="card">
      ${data.rows.length ? html`<div class="tbl-wrap"><table class="tbl resp">
        <thead><tr><th>Teklif no</th><th>Müşteri</th><th>Tarih</th><th>Geçerlilik</th><th class="r">Kalem</th><th class="r">Tutar (KDV hariç)</th><th>Durum</th><th>Takip</th></tr></thead>
        <tbody>${data.rows.map(t => html`<tr class="click" onClick=${() => go('/teklif/' + t.id)}>
          <td data-l="Teklif no"><a class="code" href=${'#/teklif/' + t.id} onClick=${e => e.stopPropagation()}>${etiket(t)}</a></td>
          <td data-l="Müşteri">${t.company}</td>
          <td data-l="Tarih">${tarihYaz(t.quote_date)}</td>
          <td data-l="Geçerlilik">${tarihYaz(t.valid_until)}</td>
          <td class="r num" data-l="Kalem">${t.kalem}</td>
          <td class="r num" data-l="Tutar"><b>${paraYaz(t.totals?.matrah || 0, t.currency)}</b></td>
          <td data-l="Durum"><${Durum} s=${t.status} ad=${DURUM_AD[t.status]} /></td>
          <td data-l="Takip" class="small">${t.follow_up_date ? html`<span style=${t.follow_up_date <= bugunISO() ? 'color:var(--red);font-weight:650' : ''}>${tarihYaz(t.follow_up_date)}</span>` : html`<span class="muted">—</span>`}</td></tr>`)}</tbody>
      </table></div>${data.more && html`<div class="bd small muted">İlk 50 sonuç gösteriliyor; aramayı daraltın.</div>`}`
      : html`<${Bos} title=${loading ? 'Yükleniyor…' : 'Teklif bulunamadı'}>${!loading && html`<div class="mt"><a class="btn p" href="#/teklif/yeni">${I.arti} Yeni teklif</a></div>`}</${Bos}>`}
    </div>`}
  </${Sayfa}>`;
}

// ---------------- Ürün arama ----------------
function UrunEkle({ onAdd, para }) {
  const [kat, setKat] = useState(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const [open, setOpen] = useState(false);
  const [manuel, setManuel] = useState(false);
  useEffect(() => { katalogYukle().then(setKat).catch(hataGoster); }, []);
  const res = useMemo(() => kat ? katalogAra(kat, q, 10) : [], [kat, q]);
  const ekle = e => { onAdd(e); setQ(''); setOpen(false); setSel(0); };
  const key = ev => {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); setSel(s => Math.min(s + 1, res.length - 1)); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); setSel(s => Math.max(s - 1, 0)); }
    else if (ev.key === 'Enter') { ev.preventDefault(); if (res[sel]) ekle(res[sel]); }
    else if (ev.key === 'Escape') setOpen(false);
  };
  return html`<div class="adder">
    <div class="row wrap">
      <div class="combo" style="flex:1;min-width:240px">
        <div class="search" style="max-width:none">${I.ara}<input class="in" placeholder=${kat ? `Ürün kodu veya adı ile katalogda ara (${kat.items.length} ürün)…` : 'Katalog yükleniyor…'}
          aria-label="Katalogda ürün ara" value=${q} onInput=${e => { setQ(e.target.value); setOpen(true); setSel(0); }} onKeyDown=${key}
          onFocus=${() => setOpen(true)} onBlur=${e => { const el = e.target; setTimeout(() => { if (document.activeElement !== el) setOpen(false); }, 150); }} data-urun-ara /></div>
        ${open && q && html`<div class="list" role="listbox">${res.length ? res.map((e, i) => html`<div class=${'opt' + (i === sel ? ' on' : '')} role="option" aria-selected=${i === sel}
            onMouseDown=${ev => { ev.preventDefault(); ekle(e); }} onMouseEnter=${() => setSel(i)}>
            <img src=${e.img} alt="" loading="lazy" /><div style="min-width:0"><span class="code">${e.code}</span>${e.variant && html` <span class="badge" style="font-size:10.5px">varyant</span>`}<small>${e.name} · ${e.cat}</small></div></div>`)
          : html`<div class="opt muted">Sonuç yok. Katalog dışı kalem için "Elle kalem ekle".</div>`}</div>`}
      </div>
      <button class="btn" type="button" onClick=${() => setManuel(true)}>${I.arti} Elle kalem ekle</button>
    </div>
    ${manuel && html`<${ManuelKalem} onClose=${() => setManuel(false)} onAdd=${k => { onAdd(null, k); setManuel(false); }} />`}
  </div>`;
}

function ManuelKalem({ onClose, onAdd }) {
  const [f, set] = useState({ product_code: '', product_name: '', specs: '' });
  const [err, setErr] = useState({});
  const ok = () => {
    const e = {}; if (!f.product_code.trim()) e.c = 'Kod zorunlu'; if (!f.product_name.trim()) e.n = 'Ürün adı zorunlu';
    setErr(e); if (Object.keys(e).length) return;
    onAdd({ product_code: f.product_code.trim().toUpperCase(), product_name: f.product_name.trim(), match_type: 'manuel', image: null,
      specs: f.specs.split('\n').map(l => l.split(':')).filter(p => p.length > 1).map(([k, ...v]) => ({ k: k.trim(), v: v.join(':').trim() })) });
  };
  return html`<${Modal} title="Katalog dışı kalem" onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Vazgeç</button><button class="btn p" onClick=${ok}>Ekle</button>`}>
    <div class="frow">
      <${Alan} label="Ürün kodu" req err=${err.c}><input class="in" value=${f.product_code} onInput=${e => set({ ...f, product_code: e.target.value })} /></${Alan}>
      <${Alan} label="Ürün adı" req err=${err.n}><input class="in" value=${f.product_name} onInput=${e => set({ ...f, product_name: e.target.value })} /></${Alan}>
      <${Alan} label="Teknik bilgiler" hint="Her satıra bir bilgi: Özellik: Değer"><textarea class="in" value=${f.specs} onInput=${e => set({ ...f, specs: e.target.value })} placeholder="Malzeme: Paslanmaz çelik"></textarea></${Alan}>
      <p class="small muted" style="margin:0">Bu kalem teklifte "elle girildi" olarak işaretlenir. Görsel eklemek için kalemdeki "Ad / açıklama / görsel düzenle" bağlantısını kullanın.</p>
    </div></${Modal}>`;
}

// ---------------- Kalem satırı ----------------
const specMetni = specs => (specs || []).map(s => `${s.k}: ${s.v}`).join('\n');
const specOku = t => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const i = l.indexOf(':'); return i > 0 ? { k: l.slice(0, i).trim(), v: l.slice(i + 1).trim() } : { k: 'Bilgi', v: l };
}).filter(x => x.k && x.v).slice(0, 12);

// Görseli tarayıcıda küçült (en fazla 900 px) ve yükle
async function gorselYukle(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Yalnızca JPEG, PNG veya WebP görsel seçin.');
  if (file.size > 15 * 1024 * 1024) throw new Error('Görsel çok büyük (en fazla 15 MB).');
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  let data = c.toDataURL('image/webp', 0.86);
  if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/jpeg', 0.86);
  return api('image.upload', { body: { data, name: file.name } });
}

// Teklife özel düzenlemeyi kaldır: kalem katalogdaki güncel haliyle yeniden kopyalanır (sunucu katalogdan alır)
async function katalogaDon(eski) {
  const kat = await katalogYukle(); const e = katalogKod(kat, eski.product_code);
  if (!e) return eski;
  const { id, _katalogaDon, ...rest } = eski; void id; void _katalogaDon;
  return { ...rest, edited: false, product_name: e.item.name, image: e.img, image_id: null, catalog_code: e.item.code, category: e.item.cat,
    specs: e.item.specs.filter(s => s.k !== 'Kullanım').slice(0, 8) };
}

function KalemDuzenle({ it, onClose, onSave }) {
  const [f, set] = useState({ product_name: it.product_name || '', specs: specMetni(it.specs), image: it.image || null, image_id: it.image_id || null });
  const [secici, setSecici] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const dosya = useRef();
  const yukle = async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { const r = await gorselYukle(file); set(x => ({ ...x, image_id: r.id, image: null })); toast('Görsel yüklendi', 'ok'); }
    catch (er) { hataGoster(er); } finally { setBusy(false); }
  };
  const kaydet = () => {
    if (!f.product_name.trim()) { setErr('Ürün adı boş olamaz'); return; }
    onSave({ ...it, edited: true, product_name: f.product_name.trim(), specs: specOku(f.specs), image: f.image, image_id: f.image_id });
  };
  const onizle = gorselUrl(f);
  return html`<${Modal} title=${`${it.product_code} · teklife özel düzenle`} onClose=${onClose} wide=${secici}
    footer=${html`${(it.match_type !== 'manuel') && html`<button class="btn g" style="margin-right:auto" title="Katalogdaki güncel ad, teknik bilgi ve görsel kullanılır"
        onClick=${() => onSave({ ...it, id: undefined, edited: false, _katalogaDon: true })}>Katalog bilgisine dön</button>`}
      <button class="btn" onClick=${onClose}>Vazgeç</button><button class="btn p" disabled=${busy} onClick=${kaydet}>Teklifte kullan</button>`}>
    <p class="small muted" style="margin-top:0">Değişiklik yalnızca bu teklifte geçerlidir; ana ürün kataloğu ve sitedeki ürün sayfası değişmez.</p>
    <div class="frow">
      <${Alan} label="Ürün adı" req err=${err}><input class="in" maxlength="300" value=${f.product_name} onInput=${e => { set({ ...f, product_name: e.target.value }); setErr(''); }} /></${Alan}>
      <${Alan} label="Teknik açıklama" hint="Her satıra bir bilgi: Özellik: Değer (en fazla 12 satır). PDF'te ilk 3 satır görünür."><textarea class="in" style="min-height:120px" value=${f.specs} onInput=${e => set({ ...f, specs: e.target.value })}></textarea></${Alan}>
      <div class="f"><span>Görsel</span>
        <div class="row wrap" style="gap:12px;align-items:center">
          ${onizle ? html`<img class="th" style="width:84px;height:84px" src=${onizle} alt="Seçili görsel" />` : html`<div class="th no" style="width:84px;height:84px">Görsel yok</div>`}
          <div class="btns">
            <button class="btn s" type="button" onClick=${() => setSecici(!secici)}>${I.resim} Katalogdan seç</button>
            <button class="btn s" type="button" disabled=${busy} onClick=${() => dosya.current.click()}>${I.talep} ${busy ? 'Yükleniyor…' : 'Görsel yükle'}</button>
            ${onizle && html`<button class="btn s g" type="button" onClick=${() => set({ ...f, image: null, image_id: null })}>Görseli kaldır</button>`}
            <input type="file" ref=${dosya} accept="image/jpeg,image/png,image/webp" hidden onChange=${yukle} />
          </div>
        </div>
        <span class="fhint">Seçilen görsel teklif kaydedilirken bu teklif sürümüne kopyalanır; sitedeki görsel sonradan değişse de bu teklif etkilenmez.</span>
      </div>
      ${secici && html`<${GorselSecici} baslangic=${(it.catalog_code || it.product_code || '').replace(/^BD-/, '').split(/[\/-]/)[0]}
        onSec=${img => { set({ ...f, image: img, image_id: null }); setSecici(false); }} />`}
    </div>
  </${Modal}>`;
}

function GorselSecici({ baslangic, onSec }) {
  const [kat, setKat] = useState(null);
  const [q, setQ] = useState(baslangic || '');
  useEffect(() => { katalogYukle().then(setKat).catch(hataGoster); }, []);
  const liste = useMemo(() => {
    if (!kat) return [];
    const n = norm(q).trim();
    if (!n) return kat.gorseller.slice(0, 40);
    const toks = n.split(/\s+/);
    return kat.gorseller.filter(g => toks.every(t => g._t.includes(t))).slice(0, 60);
  }, [kat, q]);
  return html`<div class="gsec">
    <div class="search" style="max-width:none">${I.ara}<input class="in" placeholder="Ürün kodu veya adıyla görsel ara" aria-label="Görsel ara" value=${q} onInput=${e => setQ(e.target.value)} /></div>
    <div class="ggrid">${!kat ? html`<span class="muted small">Yükleniyor…</span>` : liste.length ? liste.map(g => html`<button type="button" class="gopt" title=${`${g.code} · ${g.name}`} onClick=${() => onSec(g.img)}>
      <img src=${g.img} alt="" loading="lazy" /><span class="code">${g.code}</span></button>`) : html`<span class="muted small">Sonuç yok.</span>`}</div>
  </div>`;
}

function Kalem({ it, i, para, tutar, ro, onChange, onRemove, onEdit }) {
  const set = (k, v) => onChange(i, { ...it, [k]: v });
  const specs = (it.specs || []).filter(s => !/^ürün tipi$/i.test(s.k)).slice(0, 3).map(s => `${s.k}: ${s.v}`).join(' · ');
  const inv = k => it._err?.[k] ? 'true' : null;
  const img = gorselUrl(it);
  const teyitli = STOK_TEYITLI.includes(it.stock_status);
  return html`<div class="it" data-key=${it._key}>
    <div class="grip" title="Sürükleyerek sırala" aria-label="Sırala">${!ro && I.grip}</div>
    ${img ? html`<img class="th" src=${img} alt="" loading="lazy" />` : html`<div class="th no">Görsel yok</div>`}
    <div class="nm">
      <div class="sub"><span class="code">${it.product_code}</span>
        ${it.match_type === 'muadil' && html`<span class="badge b-muadil">Muadil</span>`}${it.match_type === 'manuel' && html`<span class="badge b-manuel">Elle girildi</span>`}${it.match_type === 'katalog_disi' && html`<span class="badge b-muadil" title="Sitemizde olmayan, üreticiden temin edilecek orijinal ürün">Katalog dışı orijinal</span>`}
        ${it.edited && html`<span class="badge b-ozel" title="Ad, teknik bilgi veya görsel bu teklif için değiştirildi">Teklife özel</span>`}
        ${it.catalog_code && it.catalog_code !== it.product_code && html`<span class="small muted">(${it.catalog_code} sayfası)</span>`}</div>
      <b>${it.product_name}</b>
      ${specs && html`<div class="specs">${specs}</div>`}
      ${ro && ekBilgi(it) && html`<div class="specs">${ekBilgi(it)}${it.doc_id && html` · <a href=${'/api/admin/?r=doc.file&id=' + it.doc_id} target="_blank" rel="noopener">${it.doc_name || 'Teknik belge'}</a>`}</div>`}
      ${ro && html`<div class="specs">Stok: ${STOK_AD[it.stock_status] || '—'}${teyitli && it.stock_checked_by ? ` (${it.stock_checked_by}, ${zamanYaz(it.stock_checked_at)})` : ''} · Sevkiyat: ${it.lead_time || '—'}</div>`}${ro && it.note && html`<div class="specs" style="color:var(--warn)">${it.note}</div>`}
      ${!ro && html`<button type="button" class="lnkbtn" onClick=${() => onEdit(i)}>${I.kalem} Ad / açıklama / görsel düzenle</button>`}
    </div>
    <div class="flds">
      <div><span class="mob">Adet</span>${ro ? html`<div class="num" style="padding-top:9px">${it.qty} ${it.unit || 'Adet'}</div>`
        : html`<input class="in num" inputmode="decimal" aria-label="Adet" aria-invalid=${inv('qty')} value=${it.qty} onInput=${e => set('qty', e.target.value)} />`}</div>
      <div><span class="mob">Birim fiyat (${PARA_AD[para]})</span>${ro ? html`<div class="num r" style="padding-top:9px;text-align:right">${fiyatYaz(it.unit_price, para)}</div>`
        : html`<input class="in num" inputmode="decimal" aria-label="Birim fiyat" aria-invalid=${inv('unit_price')} placeholder="0,00" value=${it.unit_price} onInput=${e => set('unit_price', e.target.value)} />`}</div>
      <div><span class="mob">İskonto %</span>${ro ? html`<div class="num" style="padding-top:9px;text-align:right">${Number(it.discount_pct) ? '%' + Number(it.discount_pct) : '—'}</div>`
        : html`<input class="in num" inputmode="decimal" aria-label="İskonto yüzdesi" aria-invalid=${inv('discount_pct')} placeholder="0" value=${it.discount_pct} onInput=${e => set('discount_pct', e.target.value)} />`}</div>
      <div class="tot"><span class="mob">Tutar</span>${paraYaz(tutar, para)}${Number(it.discount_pct) > 0 && html`<small>%${it.discount_pct} iskontolu</small>`}</div>
    </div>
    <div class="rmc">${!ro && html`<button class="ic rm" type="button" aria-label=${it.product_code + ' kalemini kaldır'} onClick=${() => onRemove(i)}>${I.cop}</button>`}</div>
    ${!ro && html`<div class="ex">
      <div class="stok">
        <select class=${'in' + (it.stock_status === 'teyit' ? ' st-teyit' : '')} aria-label="Stok durumu" value=${it.stock_status || 'teyit'} onChange=${e => onChange(i, { ...it, stock_status: e.target.value, stock_checked_at: null, stock_checked_by: null })}>
          ${STOK.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
        ${teyitli && html`<small class="muted">${it.stock_checked_at ? `Teyit: ${it.stock_checked_by || '—'} · ${zamanYaz(it.stock_checked_at)}` : 'Kaydedince sizin adınızla teyit edilir'}</small>`}
      </div>
      <input class="in" placeholder=${it.stock_status === 'siparis' ? 'Tedarik süresi (ör. 2 hafta)' : 'Teslim / sevkiyat süresi'} aria-label="Teslim süresi" value=${it.lead_time || ''} onInput=${e => set('lead_time', e.target.value)} />
      <input class="in" placeholder="Kalem notu (PDF'te görünür)" aria-label="Kalem notu" value=${it.note || ''} onInput=${e => set('note', e.target.value)} />
      <details class="ekb" open=${!!(it.weight_kg || it.dimensions || it.moq || it.doc_id)}><summary>Ağırlık, ebat, minimum sipariş, teknik PDF (isteğe bağlı)</summary>
        <div class="ekg">
          <input class="in num" inputmode="decimal" placeholder="Ağırlık (kg)" aria-label="Ağırlık (kg)" aria-invalid=${inv('weight_kg')} value=${it.weight_kg || ''} onInput=${e => set('weight_kg', e.target.value)} />
          <input class="in" placeholder="Ebat (ör. 85 × 50 × 59 mm)" aria-label="Ebat" value=${it.dimensions || ''} onInput=${e => set('dimensions', e.target.value)} />
          <input class="in num" inputmode="decimal" placeholder="Minimum sipariş" aria-label="Minimum sipariş miktarı" aria-invalid=${inv('moq')} value=${it.moq || ''} onInput=${e => set('moq', e.target.value)} />
          ${it.doc_id ? html`<span class="small"><a href=${'/api/admin/?r=doc.file&id=' + it.doc_id} target="_blank" rel="noopener">${it.doc_name || 'Teknik belge'}</a> <button type="button" class="lnkbtn" onClick=${() => onChange(i, { ...it, doc_id: null, doc_name: null })}>kaldır</button></span>`
            : html`<label class="btn s g" style="cursor:pointer">Teknik PDF ekle<input type="file" accept="application/pdf,.pdf" hidden onChange=${async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = await belgeYukle(f); onChange(i, { ...it, doc_id: d.id, doc_name: d.name }); toast('Teknik belge eklendi', 'ok'); } catch (er) { hataGoster(er); } }} /></label>`}
        </div>
      </details>
    </div>`}
  </div>`;
}

const sayiOku = v => Number(String(v ?? '').replace(',', '.'));
const ekBilgi = it => [sayiOku(it.weight_kg) > 0 && `Ağırlık: ${String(sayiOku(it.weight_kg)).replace('.', ',')} kg`, it.dimensions && `Ebat: ${it.dimensions}`, sayiOku(it.moq) > 0 && `Min. sipariş: ${String(sayiOku(it.moq)).replace('.', ',')}`].filter(Boolean).join(' · ');
async function belgeYukle(file) {
  if (file.size > 3.2 * 1024 * 1024) throw new Error('Teknik belge en fazla 3,2 MB olabilir.');
  const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = no; r.readAsDataURL(file); });
  return api('doc.upload', { body: { filename: file.name, data } });
}

// ---------------- PDF önizleme ----------------
function Onizleme({ teklif, onClose }) {
  const kap = useRef();
  const fiyatsiz = fiyatsizKalemler(teklif.items);
  const [st, setSt] = useState('Önizleme hazırlanıyor…');
  const [blob, setBlob] = useState(null);
  useEffect(() => {
    let iptal = false;
    (async () => {
      try {
        const ayar = await ayarGetir();
        const b = await teklifPdfBlob(teklif, ayar, { onizleme: true });
        if (iptal) return;
        setBlob(b);
        const n = await pdfSayfalariCiz(b, kap.current);
        if (!iptal) setSt(`${n} sayfa · A4`);
      } catch (e) { setSt('Önizleme oluşturulamadı: ' + e.message); }
    })();
    return () => { iptal = true; };
  }, []);
  return html`<${Modal} wide title=${`PDF önizleme · ${teklif.label || 'Kaydedilmemiş taslak'}`} onClose=${onClose}
    footer=${html`<span class="small muted" style="margin-right:auto">${st}</span><button class="btn" onClick=${onClose}>Kapat</button>
      <button class="btn p" disabled=${!blob || !teklif.label || fiyatsiz.length > 0} title=${fiyatsiz.length ? 'Fiyatı girilmemiş kalem var' : !teklif.label ? 'Önce teklifi kaydedin' : ''} onClick=${() => dosyaIndir(blob, pdfDosyaAdi(teklif))}>${I.pdf} PDF indir</button>`}>
    ${fiyatsiz.length > 0 && html`<div class="warn" style="margin-bottom:8px" data-fiyatsiz>${I.uyari}<span>Fiyatı girilmemiş kalem var: <b>${fiyatsiz.map(i => i.product_code).join(', ')}</b>. Önizleme yalnızca kontrol içindir; bu teklif PDF olarak indirilemez ve müşteriye gönderilemez.</span></div>`}
    <div class="pv" ref=${kap}><div class="wait">${st}</div></div>
  </${Modal}>`;
}

// ---------------- Mesaj hazırlama ----------------
// Stok teyidi yapılmamış kalem varsa gönderimden önce uyar (engellemez)
async function stokUyarisi(teklif) {
  const n = (teklif.items || []).filter(i => (i.stock_status || 'teyit') === 'teyit').length;
  if (!n) return true;
  return onayla({ title: 'Stok teyidi yapılmamış kalemler var', ok: 'Yine de devam et',
    text: `${n} kalemin stok durumu teyit edilmedi. PDF'te bu kalemler için "Sipariş onayında teyit edilir" yazar; stok garantisi verilmez.\n\nDevam etmeden önce stok durumunu kalem bazında teyit etmek isteyebilirsiniz.` });
}

function MesajModal({ tur, teklif, onClose, onLogged }) {
  const [ayar, setAyar] = useState(null);
  const [fiyat, setFiyat] = useState(tur !== 'wa');
  const [txt, setTxt] = useState({ wa: '', konu: '', eposta: '' });
  const [elle, setElle] = useState(false);
  useEffect(() => { ayarGetir().then(setAyar); }, []);
  useEffect(() => { if (ayar && !elle) setTxt(mesajMetinleri(teklif, ayar, { waFiyat: fiyat, epostaFiyat: fiyat })); }, [ayar, fiyat]);
  const [durum, setDurum] = useState(teklif.status === 'taslak');
  const kaydet = async () => {
    try {
      if (durum && teklif.status === 'taslak' && !(await stokUyarisi(teklif))) return;
      await api('contact.add', { body: { customer_id: teklif.customer_id, quote_id: teklif.id, kind: tur === 'wa' ? 'whatsapp' : 'eposta', note: `${teklif.label} teklifi ${tur === 'wa' ? 'WhatsApp' : 'e-posta'} ile iletildi.` } });
      if (durum && teklif.status === 'taslak') await api('quote.status', { body: { id: teklif.id, status: 'iletildi', note: tur === 'wa' ? 'WhatsApp ile iletildi' : 'E-posta ile iletildi' } });
      toast('İletişim geçmişine kaydedildi', 'ok'); onLogged(); onClose();
    } catch (e) { hataGoster(e); }
  };
  const pdf = async () => { try { dosyaIndir(await teklifPdfBlob(teklif, await ayarGetir()), pdfDosyaAdi(teklif)); } catch (e) { hataGoster(e); } };
  if (!ayar || !txt.konu) return null;
  const m = mesajMetinleri(teklif, ayar);
  const waLink = `https://wa.me/${m.waNo || ''}?text=${encodeURIComponent(txt.wa)}`;
  const mailLink = `mailto:${encodeURIComponent(teklif.customer_snapshot?.email || '')}?subject=${encodeURIComponent(txt.konu)}&body=${encodeURIComponent(txt.eposta)}`;
  const fiyatSec = html`<label class="chk"><input type="checkbox" checked=${fiyat} data-fiyat-ekle onChange=${e => { setElle(false); setFiyat(e.target.checked); }} /> Toplam tutarı mesaja ekle${elle ? html` <small class="muted">(metin yeniden oluşturulur)</small>` : ''}</label>`;
  return html`<${Modal} title=${tur === 'wa' ? 'WhatsApp mesajı hazırla' : 'E-posta metni hazırla'} onClose=${onClose}
    footer=${html`<label class="chk" style="margin-right:auto">${teklif.status === 'taslak' && html`<input type="checkbox" checked=${durum} onChange=${e => setDurum(e.target.checked)} /> Gönderdikten sonra durumu "Müşteriye iletildi" yap`}</label>
      <button class="btn" onClick=${kaydet}>${I.tamam} Gönderdim, kaydet</button>`}>
    <p class="small muted" style="margin-top:0">Mesaj otomatik gönderilmez. Metni kopyalayın ya da uygulamada açın, PDF'i ekleyip kendiniz gönderin.${tur === 'wa' ? ' Fiyat varsayılan olarak mesaja yazılmaz; tutar PDF teklifte yer alır.' : ''}</p>
    <div style="margin-bottom:10px">${fiyatSec}</div>
    ${tur === 'wa' ? html`<${Alan} label=${`Alıcı: ${m.waNo ? '+' + m.waNo : 'numara kayıtlı değil'}`}><textarea class="in" style="min-height:220px" value=${txt.wa} onInput=${e => { setElle(true); setTxt({ ...txt, wa: e.target.value }); }}></textarea></${Alan}>
      <div class="btns mt"><button class="btn" onClick=${() => panoyaKopyala(txt.wa)}>${I.kopya} Metni kopyala</button><button class="btn" onClick=${pdf}>${I.pdf} PDF indir</button>
        <a class="btn ok" href=${waLink} target="_blank" rel="noopener noreferrer">${I.wa} WhatsApp'ta aç</a></div>`
    : html`<div class="frow"><${Alan} label=${`Alıcı: ${teklif.customer_snapshot?.email || 'e-posta kayıtlı değil'}`}><input class="in" value=${txt.konu} aria-label="Konu" onInput=${e => { setElle(true); setTxt({ ...txt, konu: e.target.value }); }} /></${Alan}>
      <textarea class="in" style="min-height:240px" aria-label="E-posta metni" value=${txt.eposta} onInput=${e => { setElle(true); setTxt({ ...txt, eposta: e.target.value }); }}></textarea></div>
      <div class="btns mt"><button class="btn" onClick=${() => panoyaKopyala(`${txt.konu}\n\n${txt.eposta}`)}>${I.kopya} Kopyala</button><button class="btn" onClick=${pdf}>${I.pdf} PDF indir</button>
        <a class="btn d" href=${mailLink}>${I.mail} E-posta uygulamasında aç</a></div>`}
  </${Modal}>`;
}

function DurumModal({ teklif, onClose, onDone }) {
  const [s, setS] = useState(teklif.status === 'taslak' ? 'iletildi' : teklif.status);
  const [note, setNote] = useState('');
  const kaydet = async () => {
    if (teklif.status === 'taslak' && s === 'iletildi' && !(await stokUyarisi(teklif))) return;
    try { const r = await api('quote.status', { body: { id: teklif.id, status: s, note } }); toast('Durum güncellendi', 'ok'); onDone(r); onClose(); }
    catch (e) { hataGoster(e); }
  };
  return html`<${Modal} title="Teklif durumunu değiştir" onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Vazgeç</button><button class="btn p" onClick=${kaydet}>Kaydet</button>`}>
    <div class="frow">
      <${Alan} label="Yeni durum"><select class="in" value=${s} onChange=${e => setS(e.target.value)}>${DURUMLAR.filter(([k]) => k !== 'taslak').map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></${Alan}>
      <${Alan} label="Not (isteğe bağlı)"><textarea class="in" value=${note} onInput=${e => setNote(e.target.value)} placeholder="Örn. müşteri fiyat revizyonu istedi"></textarea></${Alan}>
      ${s === 'revizyon' && html`<p class="small muted" style="margin:0">Revizyon istendi olarak işaretledikten sonra "Revize et" ile yeni bir sürüm hazırlayabilirsiniz; önceki sürüm geçmişte korunur.</p>`}
    </div></${Modal}>`;
}

// ---------------- Teklif sayfası ----------------
let keySeq = 1;
const virgul = v => String(v).replace('.', ',');
const sayiForm = v => (v === null || v === undefined || v === '' || !Number(v) ? '' : virgul(String(Number(v))));
const kalemFormu = it => ({ ...it, weight_kg: sayiForm(it.weight_kg), moq: sayiForm(it.moq), _key: keySeq++, qty: virgul(String(it.qty ?? 1).replace(/\.00$/, '')), unit_price: it.unit_price != null && it.unit_price !== '' ? virgul(String(it.unit_price).replace(/(\.\d\d)00$/, '$1')) : '', discount_pct: Number(it.discount_pct) ? virgul(String(Number(it.discount_pct))) : '' });

function bosTeklif(ayar, customer) {
  const t = ayar.teklif; const d = bugunISO();
  return {
    customer_id: customer?.id || null, customer_snapshot: customer || null, currency: t.para || 'TRY', quote_date: d, valid_until: gunEkle(d, t.gecerlilik_gun || 7),
    vat_rate: String(t.kdv ?? 20), vat_mode: t.kdv_modu || 'haric', discount_pct: '', payment_terms: t.odeme, shipping_terms: t.kargo,
    delivery_terms: t.teslimat, conditions: t.kosullar, notes: '', internal_note: '', follow_up_date: '', follow_up_note: '', items: [], status: 'taslak',
  };
}

export function TeklifSayfasi({ id }) {
  const yeni = id === 'yeni';
  const [t, setT] = useState(null);
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const [kirli, setKirli] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [alanHata, setAlanHata] = useState({});
  const [ayar, setAyar] = useState(null);
  const [duzenle, setDuzenle] = useState(null);
  const listRef = useRef();

  const yukle = useCallback(async () => {
    try {
      const a = await ayarGetir(); setAyar(a);
      if (yeni) {
        const cid = hashQuery().get('musteri');
        const c = cid ? await api('customer', { params: { id: cid } }).catch(() => null) : null;
        setT(null); setForm(bosTeklif(a, c));
      } else {
        const r = await api('quote', { params: { id } });
        setT(r); setForm({ ...r, discount_pct: Number(r.discount_pct) ? String(Number(r.discount_pct)) : '', vat_rate: String(Number(r.vat_rate)), dealer_discount_pct: sayiForm(r.dealer_discount_pct), shipping_cost: sayiForm(r.shipping_cost), items: r.items.map(kalemFormu) });
      }
      setKirli(false);
    } catch (e) { setErr(e); }
  }, [id]);
  useEffect(() => { yukle(); }, [yukle]);
  useEffect(() => {
    const f = e => { if (kirli) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f);
  }, [kirli]);

  const ro = !!t && (t.status !== 'taslak' || !!t.superseded_by);
  const upd = patch => { setForm(f => ({ ...f, ...patch })); setKirli(true); };
  const kalemDegis = (i, v) => { setForm(f => { const items = f.items.slice(); items[i] = v; return { ...f, items }; }); setKirli(true); };
  const kalemSil = i => { setForm(f => ({ ...f, items: f.items.filter((_, j) => j !== i) })); setKirli(true); };
  // tüm kalemlerin stok durumunu tek seferde değiştir; teyit zamanı / kişisi kayıtta sunucuda damgalanır
  const [topluStok, setTopluStok] = useState('');
  const stokTopluUygula = () => {
    if (!topluStok) return;
    const n = form.items.filter(it => (it.stock_status || 'teyit') !== topluStok).length;
    setForm(f => ({ ...f, items: f.items.map(it => (it.stock_status || 'teyit') === topluStok ? it : { ...it, stock_status: topluStok, stock_checked_at: null, stock_checked_by: null }) }));
    if (n) setKirli(true);
    toast(n ? `${n} kalemin stok durumu "${STOK_AD[topluStok]}" yapıldı. Kaydetmeyi unutmayın.` : 'Tüm kalemler zaten bu durumda.', n ? 'ok' : undefined);
    setTopluStok('');
  };
  const kalemEkle = (e, manuel) => {
    const k = manuel ? { ...manuel, catalog_code: null, category: null } : {
      product_code: e.code, catalog_code: e.item.code, product_name: e.item.name, image: e.img, category: e.item.cat,
      specs: e.item.specs.filter(s => s.k !== 'Kullanım').slice(0, 8), match_type: 'katalog',
    };
    setForm(f => {
      const ayni = f.items.findIndex(x => x.product_code === k.product_code);
      if (ayni > -1) { toast(`${k.product_code} zaten listede; adedi artırıldı`); const items = f.items.slice(); items[ayni] = { ...items[ayni], qty: String((Number(String(items[ayni].qty).replace(',', '.')) || 0) + 1) }; return { ...f, items }; }
      return { ...f, items: [...f.items, kalemFormu({ ...k, qty: 1, unit: 'Adet', unit_price: '', discount_pct: '', stock_status: 'teyit', lead_time: '' })] };
    });
    setKirli(true);
  };

  // sürükle bırak
  useEffect(() => {
    if (!listRef.current || ro) return;
    const s = Sortable.create(listRef.current, {
      handle: '.grip', draggable: '.it:not(.head)', animation: 150, ghostClass: 'sortable-ghost', chosenClass: 'sortable-chosen',
      onEnd: ev => {
        const from = ev.oldDraggableIndex, to = ev.newDraggableIndex;
        if (from === to) return;
        // DOM'u geri al, sırayı state üzerinden uygula (Preact ile çakışmasın)
        const el = ev.item, parent = ev.from;
        parent.removeChild(el); parent.insertBefore(el, parent.children[from + 1] || null);
        setForm(f => { const items = f.items.slice(); const [m] = items.splice(from, 1); items.splice(to, 0, m); return { ...f, items }; });
        setKirli(true);
      },
    });
    return () => s.destroy();
  }, [listRef.current, ro, !!form]);

  const sonuc = useMemo(() => form ? hesapla(form.items.map(i => ({ ...i, qty: olcekli(i.qty, 2) === null ? 0 : i.qty, unit_price: olcekli(i.unit_price, 4) === null ? 0 : i.unit_price })), { ...form, shipping_cost: olcekli(form.shipping_cost, 2) === null ? 0 : form.shipping_cost, dealer_discount_pct: olcekli(form.dealer_discount_pct, 2) === null ? 0 : form.dealer_discount_pct }) : null, [form]);

  const kaydet = async (sessiz) => {
    const ah = {};
    if (!form.customer_id && !form.new_customer) ah.customer = 'Müşteri seçin';
    if (!form.items.length) ah.items = 'En az bir ürün ekleyin';
    if (form.shipping_cost && (olcekli(form.shipping_cost, 2) === null || Number(olcekli(form.shipping_cost, 2)) < 0)) ah.shipping_cost = 'Geçerli bir tutar girin';
    if (form.dealer_discount_pct && (olcekli(form.dealer_discount_pct, 2) === null || Number(olcekli(form.dealer_discount_pct, 2)) > 10000)) ah.dealer_discount_pct = '0–100 arası bir oran girin';
    const items = form.items.map(it => {
      const e = {};
      if (olcekli(it.qty, 2) === null || Number(olcekli(it.qty, 2)) <= 0) e.qty = 1;
      if (olcekli(it.unit_price, 4) === null) e.unit_price = 1;
      if (it.discount_pct && (olcekli(it.discount_pct, 2) === null || Number(olcekli(it.discount_pct, 2)) > 10000)) e.discount_pct = 1;
      if (it.weight_kg && olcekli(it.weight_kg, 3) === null) e.weight_kg = 1;
      if (it.moq && (olcekli(it.moq, 2) === null || Number(olcekli(it.moq, 2)) <= 0)) e.moq = 1;
      return { ...it, _err: Object.keys(e).length ? e : null };
    });
    if (items.some(i => i._err)) { ah.items = 'İşaretli adet / fiyat / ağırlık / minimum sipariş alanlarını düzeltin (birim fiyat zorunlu; 0 da girilebilir).'; setForm(f => ({ ...f, items })); }
    setAlanHata(ah);
    if (Object.keys(ah).length) { toast(Object.values(ah)[0], 'err'); return null; }
    setBusy(true);
    try {
      const body = {
        ...form, id: t?.id,
        dealer_discount_pct: form.dealer_discount_pct || '0', shipping_cost: form.shipping_cost || null, customer_ref: form.customer_ref || null,
        items: form.items.map(({ _key, _err, doc_name, doc_size, ...it }) => ({ ...it, discount_pct: it.discount_pct || '0', weight_kg: it.weight_kg || null, moq: it.moq || null, dimensions: it.dimensions || null, doc_id: it.doc_id || null })),
      };
      delete body.events; delete body.revisions; delete body.customer_snapshot;
      const r = await api('quote.save', { body });
      setT(r); setForm({ ...r, discount_pct: Number(r.discount_pct) ? String(Number(r.discount_pct)) : '', vat_rate: String(Number(r.vat_rate)), dealer_discount_pct: sayiForm(r.dealer_discount_pct), shipping_cost: sayiForm(r.shipping_cost), items: r.items.map(kalemFormu) });
      setKirli(false);
      if (!sessiz) toast(yeni ? `${r.label} oluşturuldu` : 'Kaydedildi', 'ok');
      if (yeni) history.replaceState(null, '', '#/teklif/' + r.id);
      return r;
    } catch (e) { setAlanHata(e.fields || {}); hataGoster(e); return null; }
    finally { setBusy(false); }
  };

  const guncel = () => ({ ...form, label: t?.label, customer_snapshot: form.customer_snapshot || t?.customer_snapshot,
    items: form.items.map(i => ({ ...i, qty: olcekli(i.qty, 2) === null ? 0 : i.qty, unit_price: olcekli(i.unit_price, 4) === null ? 0 : i.unit_price, discount_pct: i.discount_pct || 0 })) });

  const pdfIndir = async () => {
    let src = t;
    if (!ro && (kirli || !t)) src = await kaydet(true);
    if (!src) return;
    if (!fiyatKontrol()) return;
    try { setBusy(true); dosyaIndir(await teklifPdfBlob(src, await ayarGetir()), pdfDosyaAdi(src)); }
    catch (e) { hataGoster(e); } finally { setBusy(false); }
  };
  const islem = async (route, body, msg, sonra) => {
    try { setBusy(true); const r = await api(route, { body }); if (msg) toast(msg, 'ok'); sonra ? sonra(r) : go('/teklif/' + r.id); }
    catch (e) { hataGoster(e); } finally { setBusy(false); }
  };
  const fiyatKontrol = () => { const e = fiyatsizKalemler(form.items); if (e.length) { toast(`Fiyatı girilmemiş kalem var (${e.map(i => i.product_code).join(', ')}). 0 fiyatlı teklif gönderilemez.`, 'err'); return false; } return true; };
  const kaydedilmisMi = async () => { if (kirli && !ro) { const r = await kaydet(true); return !!r; } return true; };

  if (err) return html`<${Sayfa} title="Teklif"><${Hata} e=${err} retry=${yukle} /></${Sayfa}>`;
  if (!form) return html`<${Sayfa} title=${yeni ? 'Yeni teklif' : 'Teklif'}><${Yukleniyor} /></${Sayfa}>`;

  const p = form.currency;
  const sonRev = t && !t.superseded_by;
  const actions = html`
    ${!ro && html`<button class="btn d" disabled=${busy} onClick=${() => kaydet()}>${I.kaydet} ${kirli || yeni ? 'Kaydet' : 'Kaydedildi'}</button>`}
    <button class="btn" onClick=${() => setModal('onizle')}>${I.goz} Önizleme</button>
    <button class="btn p" disabled=${busy} onClick=${pdfIndir}>${I.pdf} PDF indir</button>`;

  return html`<${Sayfa} title=${t ? t.label : 'Yeni teklif'} crumb=${html`<a href="#/teklifler">Teklifler</a>${t && html` · ${form.customer_snapshot?.company || ''}`}`} actions=${actions}>
    ${t && t.superseded_by && html`<div class="tag-ro">${I.uyari}<span>Bu sürüm revize edildi ve salt okunurdur. Güncel sürüm: <a href=${'#/teklif/' + t.superseded_by}>${t.revisions.find(r => r.id === t.superseded_by)?.number}-R${t.revisions.find(r => r.id === t.superseded_by)?.revision}</a></span></div>`}
    ${t && !t.superseded_by && ro && html`<div class="tag-ro">${I.uyari}<span style="flex:1">Bu teklif "${DURUM_AD[t.status]}" durumunda; gönderilmiş sürüm korunur. Değişiklik için yeni revizyon oluşturun.</span>
      <button class="btn s" onClick=${() => islem('quote.revise', { id: t.id }, 'Yeni revizyon oluşturuldu')}>${I.revize} Revize et</button></div>`}

    <div class="split">
      <div>
        <div class="card">
          <div class="hd"><h2>Müşteri ve teklif bilgileri</h2>${t && html`<span class="sp"></span><${Durum} s=${t.status} ad=${DURUM_AD[t.status]} />`}</div>
          <div class="bd frow">
            ${ro ? html`<div><span class="lbl">Müşteri</span><div style="margin-top:4px"><a href=${'#/musteri/' + t.customer_id}><b>${t.customer_snapshot.company}</b></a>
                <div class="muted small">${[t.customer_snapshot.contact, t.customer_snapshot.phone, t.customer_snapshot.email].filter(Boolean).join(' · ')}</div></div></div>`
              : html`<${MusteriSec} value=${form.customer_snapshot} err=${alanHata.customer || alanHata.customer_id}
                  onChange=${c => upd({ customer_id: c?.id || null, customer_snapshot: c })} />`}
            <div class="grid g4">
              <${Alan} label="Teklif tarihi" req err=${alanHata.quote_date}><${TarihGirdi} label="Teklif tarihi" disabled=${ro} invalid=${!!alanHata.quote_date} value=${form.quote_date} onChange=${v => upd({ quote_date: v })} /></${Alan}>
              <${Alan} label="Geçerlilik tarihi" req err=${alanHata.valid_until}><${TarihGirdi} label="Geçerlilik tarihi" disabled=${ro} invalid=${!!alanHata.valid_until} value=${form.valid_until} onChange=${v => upd({ valid_until: v })} /></${Alan}>
              <div class="f"><span>Para birimi</span><div class="seg" role="group" aria-label="Para birimi">${PARA_BIRIMLERI.map(c => html`<button type="button" disabled=${ro} class=${p === c ? 'on' : ''} aria-pressed=${p === c} onClick=${() => upd({ currency: c })}>${PARA_AD[c]}</button>`)}</div></div>
              <div class="f"><span>Fiyatlar</span><div class="seg" role="group" aria-label="KDV durumu">
                <button type="button" disabled=${ro} class=${form.vat_mode === 'haric' ? 'on' : ''} onClick=${() => upd({ vat_mode: 'haric' })}>KDV hariç</button>
                <button type="button" disabled=${ro} class=${form.vat_mode === 'dahil' ? 'on' : ''} onClick=${() => upd({ vat_mode: 'dahil' })}>KDV dahil</button></div></div>
            </div>
            <div class="grid g4">
              <${Alan} label="KDV oranı (%)" err=${alanHata.vat_rate}><input class="in num" inputmode="decimal" disabled=${ro} value=${form.vat_rate} onInput=${e => upd({ vat_rate: e.target.value })} /></${Alan}>
              <${Alan} label="Genel iskonto (%)" err=${alanHata.discount_pct}><input class="in num" inputmode="decimal" disabled=${ro} placeholder="0" value=${form.discount_pct} onInput=${e => upd({ discount_pct: e.target.value })} /></${Alan}>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="hd"><h2>Ürünler</h2><span class="badge">${form.items.length} kalem</span><span class="sp"></span>${!ro && form.items.length > 1 && html`<span class="small muted">Sıralamak için ⠿ tutamağını sürükleyin</span>`}</div>
          ${!ro && form.items.length > 0 && html`<div class="bd" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding-top:0" data-toplu-stok>
            <span class="small muted">Tüm kalemlerin stok durumu:</span>
            <select class="in" style="width:auto" aria-label="Toplu stok durumu" value=${topluStok} onChange=${e => setTopluStok(e.target.value)}>
              <option value="">Seçin…</option>${STOK.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
            <button type="button" class="btn" disabled=${!topluStok} onClick=${stokTopluUygula}>Tümüne uygula</button></div>`}
          <div class="items" ref=${listRef}>
            <div class="it head"><span></span><span>Görsel</span><span>Ürün</span><span class="r">Adet</span><span class="r">Birim fiyat</span><span class="r">İsk. %</span><span class="r">Tutar</span><span></span></div>
            ${form.items.map((it, i) => html`<${Kalem} key=${it._key} it=${it} i=${i} para=${p} ro=${ro} tutar=${sonuc.satirlar[i]?.tutar || 0} onChange=${kalemDegis} onRemove=${kalemSil} onEdit=${setDuzenle} />`)}
          </div>
          ${!form.items.length && html`<div class="empty" style="padding:22px"><b>Henüz ürün yok</b>Aşağıdan ürün kodu veya adıyla arayıp ekleyin.</div>`}
          ${alanHata.items && html`<div class="bd ferr">${alanHata.items}</div>`}
          ${!ro && html`<${UrunEkle} onAdd=${kalemEkle} para=${p} />`}
        </div>

        <details class="card dig" style="padding:12px 16px" open=${!!(form.customer_ref || Number(String(form.shipping_cost || '').replace(',', '.')) || Number(String(form.dealer_discount_pct || '').replace(',', '.')))} data-ihracat>
          <summary><b>İhracat ve tedarik bilgileri</b> <span class="small muted">— isteğe bağlı: müşteri talep referansı, nakliye ücreti, bayi / tedarikçi indirimi</span></summary>
          <div class="grid g3" style="margin-top:10px">
            <${Alan} label="Müşteri talep referansı" hint="PDF'te teklif numarasının altında görünür"><input class="in" disabled=${ro} placeholder="ör. müşterinin fiyat talebi no" value=${form.customer_ref || ''} onInput=${e => upd({ customer_ref: e.target.value })} /></${Alan}>
            <${Alan} label=${`Nakliye ücreti (${PARA_AD[p]}, ${form.vat_mode === 'dahil' ? 'KDV dahil' : 'KDV hariç'})`} err=${alanHata.shipping_cost}><input class="in num" inputmode="decimal" disabled=${ro} placeholder="0,00" value=${form.shipping_cost || ''} onInput=${e => upd({ shipping_cost: e.target.value })} /></${Alan}>
            <${Alan} label="Bayi / tedarikçi indirimi (%)" err=${alanHata.dealer_discount_pct} hint="Genel iskontodan sonra uygulanır"><input class="in num" inputmode="decimal" disabled=${ro} placeholder="0" value=${form.dealer_discount_pct || ''} onInput=${e => upd({ dealer_discount_pct: e.target.value })} /></${Alan}>
          </div>
          <div class="small muted">Ürün ağırlığı, ebatı, minimum sipariş miktarı ve teknik PDF belgesi her ürün satırındaki "isteğe bağlı" bölümden girilir.</div>
        </details>

        <div class="card">
          <div class="hd"><h2>Koşullar ve notlar</h2></div>
          <div class="bd frow">
            <div class="grid g3">
              <${Alan} label="Ödeme"><input class="in" disabled=${ro} value=${form.payment_terms || ''} onInput=${e => upd({ payment_terms: e.target.value })} /></${Alan}>
              <${Alan} label="Kargo"><input class="in" disabled=${ro} value=${form.shipping_terms || ''} onInput=${e => upd({ shipping_terms: e.target.value })} /></${Alan}>
              <${Alan} label="Sevkiyat"><input class="in" disabled=${ro} value=${form.delivery_terms || ''} onInput=${e => upd({ delivery_terms: e.target.value })} /></${Alan}>
            </div>
            <${Alan} label="Teklif koşulları (PDF'te)"><textarea class="in" disabled=${ro} value=${form.conditions || ''} onInput=${e => upd({ conditions: e.target.value })}></textarea></${Alan}>
            <${Alan} label="Özel notlar (PDF'te)"><textarea class="in" disabled=${ro} value=${form.notes || ''} onInput=${e => upd({ notes: e.target.value })}></textarea></${Alan}>
            <${Alan} label="İç not (yalnızca panelde görünür)"><textarea class="in" disabled=${ro} value=${form.internal_note || ''} onInput=${e => upd({ internal_note: e.target.value })}></textarea></${Alan}>
          </div>
        </div>
      </div>

      <div class="stick">
        <div class="card">
          <div class="hd"><h2>Özet</h2><span class="sp"></span><span class="small muted">${sonuc.kalem} kalem · ${new Intl.NumberFormat('tr-TR').format(sonuc.adet)} adet</span></div>
          <div class="bd totals">
            ${sonuc.satirIskonto > 0 && html`<div class="tr"><span>Satır iskontoları</span><span>−${paraYaz(sonuc.satirIskonto, p)}</span></div>`}
            <div class="tr"><span>Ara toplam</span><span>${paraYaz(sonuc.satirToplam, p)}</span></div>
            ${sonuc.genelIskonto > 0 && html`<div class="tr"><span>Genel iskonto (%${form.discount_pct})</span><span>−${paraYaz(sonuc.genelIskonto, p)}</span></div>`}
            ${sonuc.bayiIskonto > 0 && html`<div class="tr"><span>Bayi / tedarikçi indirimi (%${form.dealer_discount_pct})</span><span>−${paraYaz(sonuc.bayiIskonto, p)}</span></div>`}
            ${sonuc.nakliye > 0 && html`<div class="tr"><span>Nakliye ücreti</span><span>${paraYaz(sonuc.nakliye, p)}</span></div>`}
            <div class="tr sub"><span>${form.vat_mode === 'dahil' ? 'KDV hariç tutar' : 'Toplam (KDV hariç)'}</span><span>${paraYaz(sonuc.matrah, p)}</span></div>
            <div class="tr"><span>KDV (%${form.vat_rate || 0}${form.vat_mode === 'dahil' ? ', dahil' : ''})</span><span>${paraYaz(sonuc.kdv, p)}</span></div>
            <div class="tr big"><span>Genel toplam</span><span>${paraYaz(sonuc.toplam, p)}</span></div>
          </div>
        </div>

        ${t && html`<div class="card">
          <div class="hd"><h2>İşlemler</h2></div>
          <div class="bd btns">
            <button class="btn" onClick=${async () => { if (await kaydedilmisMi() && fiyatKontrol()) setModal('wa'); }}>${I.wa} WhatsApp mesajı</button>
            <button class="btn" onClick=${async () => { if (await kaydedilmisMi() && fiyatKontrol()) setModal('mail'); }}>${I.mail} E-posta metni</button>
            <button class="btn" onClick=${async () => { if (await kaydedilmisMi()) islem('quote.copy', { id: t.id }, 'Teklif kopyalandı'); }}>${I.kopya} Kopyala</button>
            ${sonRev && t.status !== 'taslak' && html`<button class="btn" onClick=${() => islem('quote.revise', { id: t.id }, 'Yeni revizyon oluşturuldu')}>${I.revize} Revize et</button>`}
            ${sonRev && html`<button class="btn" onClick=${async () => { if (await kaydedilmisMi()) setModal('durum'); }}>Durum: ${DURUM_AD[t.status]}</button>`}
            ${t.status === 'taslak' && sonRev && html`<button class="btn danger" onClick=${async () => {
              if (await onayla({ title: 'Taslağı sil', text: `${t.label} kalıcı olarak silinecek.`, ok: 'Sil', danger: true })) islem('quote.delete', { id: t.id }, 'Taslak silindi', r => go(r.parent_id ? '/teklif/' + r.parent_id : '/teklifler'));
            }}>${I.cop} Sil</button>`}
          </div>
        </div>

        <${Takip} t=${t} onDone=${r => { setT(r); setForm(f => ({ ...f, follow_up_date: r.follow_up_date, follow_up_note: r.follow_up_note })); }} />

        ${t.revisions.length > 1 && html`<div class="card"><div class="hd"><h2>Revizyon geçmişi</h2></div><div class="bd">${t.revisions.map(r => html`<div class="row" style="padding:5px 0">
          <a class="code" href=${'#/teklif/' + r.id} style=${r.id === t.id ? 'color:var(--red)' : ''}>${r.revision ? `${r.number}-R${r.revision}` : r.number}</a>
          <${Durum} s=${r.status} ad=${DURUM_AD[r.status]} /><span class="sp"></span><span class="small num">${paraYaz(r.totals?.matrah || 0, t.currency)}</span></div>`)}</div></div>`}

        <div class="card"><div class="hd"><h2>Teklif geçmişi</h2></div><div class="bd"><ul class="tl">${t.events.slice().reverse().map(e => html`<li>
          <b>${e.kind === 'durum' ? `${DURUM_AD[e.from_status] || '—'} → ${DURUM_AD[e.to_status]}` : e.kind === 'olusturuldu' ? 'Oluşturuldu' : e.kind === 'takip' ? 'Takip' : e.kind === 'revize' ? 'Revize edildi' : e.kind}</b>
          ${e.note && html`<div>${e.note}</div>`}<small>${zamanYaz(e.at)} · ${e.user_name || 'Sistem'}</small></li>`)}</ul></div></div>`}
      </div>
    </div>

    ${duzenle !== null && form.items[duzenle] && html`<${KalemDuzenle} it=${form.items[duzenle]} onClose=${() => setDuzenle(null)}
      onSave=${async v => { const i = duzenle; setDuzenle(null); kalemDegis(i, v._katalogaDon ? await katalogaDon(form.items[i]) : v); }} />`}
    ${modal === 'onizle' && html`<${Onizleme} teklif=${guncel()} onClose=${() => setModal(null)} />`}
    ${(modal === 'wa' || modal === 'mail') && html`<${MesajModal} tur=${modal} teklif=${{ ...t }} onClose=${() => setModal(null)} onLogged=${yukle} />`}
    ${modal === 'durum' && html`<${DurumModal} teklif=${t} onClose=${() => setModal(null)} onDone=${r => { setT(r); setForm(f => ({ ...f, status: r.status })); }} />`}
  </${Sayfa}>`;
}

function Takip({ t, onDone }) {
  const [f, set] = useState({ date: t.follow_up_date || '', note: t.follow_up_note || '' });
  const kaydet = async (temizle) => {
    try { const r = await api('quote.followup', { body: temizle ? { id: t.id, date: '', note: '' } : { id: t.id, ...f } }); if (temizle) set({ date: '', note: '' }); toast(temizle ? 'Takip kaldırıldı' : 'Takip tarihi kaydedildi', 'ok'); onDone(r); }
    catch (e) { hataGoster(e); }
  };
  return html`<div class="card"><div class="hd"><h2>Takip ve hatırlatma</h2></div><div class="bd frow">
    <div class="grid g2" style="grid-template-columns:150px 1fr">
      <${Alan} label="Takip tarihi"><${TarihGirdi} label="Takip tarihi" value=${f.date} onChange=${v => set({ ...f, date: v })} /></${Alan}>
      <${Alan} label="Not"><input class="in" value=${f.note} placeholder="Örn. fiyatı sor" onInput=${e => set({ ...f, note: e.target.value })} /></${Alan}>
    </div>
    <div class="btns"><button class="btn s d" onClick=${() => kaydet(false)} disabled=${!f.date}>${I.zil} Hatırlatma kaydet</button>
      ${t.follow_up_date && html`<button class="btn s g" onClick=${() => kaydet(true)}>Kaldır</button>`}
      <span class="small muted">Panoda "Takip edilmesi gerekenler" listesinde görünür.</span></div>
  </div></div>`;
}
