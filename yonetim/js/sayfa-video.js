// Video Yönetimi: liste, düzenleme, uzman onayı ve yayın. Kurallar video-ortak.js içinde sunucuyla ortaktır.
import { html, useState, useEffect, useMemo, useRef, api, useApi, Sayfa, Yukleniyor, Hata, Bos, Modal, Alan, TarihGirdi, I, go, toast, hataGoster, zamanYaz, tarihYaz, bugunISO, norm, onayla } from './ui.js';
import { KATEGORILER, SES, YT_KANAL, bosVideo, slugYap, ytKimlik, yayinEngelleri, htmlMetin } from './video-ortak.js';
import { mp4Oku, dosyaOzeti, depoyaYukle, kapakGorselden, kapakKareden } from './video-dosya.js';

const KAT = Object.fromEntries(KATEGORILER);
const kapakUrl = (id, ad) => `/api/admin/?r=video.cover&id=${id}&ad=${encodeURIComponent(ad)}`;
const sureYaz = s => s > 0 ? `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}` : '';
const sureOku = t => { t = String(t || '').trim().replace(',', '.'); const m = /^(\d+):([0-5]?\d)$/.exec(t); return m ? +m[1] * 60 + +m[2] : /^\d+(\.\d+)?$/.test(t) ? +t : null; };
// Sitede hangi sürümün yayında olduğu, üreticinin yazdığı dosyadan okunur
const siteSurumu = () => fetch('/videolar/surum.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
function siteDurumu(r, surum) {
  if (!surum) return null;
  if (r.durum === 'yayinda') return surum[r.slug] === r.yayin_ozet ? ['ok', 'Sitede güncel'] : ['warn', 'Site güncellemesi bekleniyor'];
  return surum[r.slug] ? ['warn', 'Siteden kaldırılması bekleniyor'] : null;
}
const Rozet = ({ r, surum }) => { const s = siteDurumu(r, surum); return html`<span class="row wrap" style="gap:5px"><span class=${'badge ' + (r.durum === 'yayinda' ? 'b-onaylandi' : 'b-taslak')}><i></i>${r.durum === 'yayinda' ? 'Yayında' : 'Taslak'}</span>
  ${r.degisti && html`<span class="badge b-revizyon">Yayınlanmamış değişiklik</span>`}${s && html`<span class=${'badge ' + (s[0] === 'ok' ? 'b-onaylandi' : 'b-revizyon')}>${s[1]}</span>`}</span>`; };

export function Videolar() {
  const { data, error, reload } = useApi('videos'); const [surum, setSurum] = useState(null); const [q, setQ] = useState(''); const [d, setD] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { siteSurumu().then(setSurum); }, [data]);
  const rows = (data?.rows || []).filter(r => (!d || r.durum === d) && norm([r.baslik, r.slug, KAT[r.kategori], ...r.urunler].join(' ')).includes(norm(q)));
  const bekler = surum && (data?.rows || []).some(r => siteDurumu(r, surum)?.[0] === 'warn');
  const guncelle = async () => { setBusy(true); try { const s = await api('video.site', { body: {} }); toast(s.mesaj, s.durum === 'basladi' ? 'ok' : 'err'); } catch (e) { hataGoster(e); } finally { setBusy(false); } };
  return html`<${Sayfa} title="Video Yönetimi" crumb="Ürün kullanım videoları · yalnızca yönetici" actions=${html`<a class="btn" href=${YT_KANAL} target="_blank" rel="noopener">YouTube kanalı</a><a class="btn p" href="#/video/yeni">${I.arti} Yeni video</a>`}>
    ${data && (!data.ayar.otomatik || !data.ayar.depo) && html`<div class="card mb"><div class="bd small frow">
      ${!data.ayar.otomatik && html`<span><b>Otomatik site güncellemesi kapalı.</b> Yayınladığınız videolar, GitHub’daki “Video yayını” iş akışı elle çalıştırılınca siteye işlenir.</span>`}
      ${!data.ayar.depo && html`<span><b>MP4 yükleme kapalı.</b> Video deposu tanımlı değil. YouTube bağlantısıyla video ekleyebilirsiniz.</span>`}</div></div>`}
    ${bekler && html`<div class="warn mb">${I.uyari}<span>Sitede henüz görünmeyen değişiklik var. Yayından hemen sonraki birkaç dakika için bu normaldir.</span>${data.ayar.otomatik && html`<button class="btn s" disabled=${busy} onClick=${guncelle}>Siteyi güncelle</button>`}</div>`}
    <div class="bar"><div class="search">${I.ara}<input class="in" type="search" placeholder="Başlık, ürün kodu veya kategori" aria-label="Video ara" value=${q} onInput=${e => setQ(e.target.value)} /></div>
      <div class="chips">${[['', 'Tümü'], ['yayinda', 'Yayında'], ['taslak', 'Taslak']].map(([k, l]) => html`<button class=${'chip' + (d === k ? ' on' : '')} aria-pressed=${d === k} onClick=${() => setD(k)}>${l}<span>${(data?.rows || []).filter(r => !k || r.durum === k).length}</span></button>`)}</div></div>
    ${error ? html`<${Hata} e=${error} retry=${reload} />` : !data ? html`<${Yukleniyor} />` : html`<div class="card">${rows.length ? html`<div class="tbl-wrap"><table class="tbl resp"><thead><tr><th></th><th>Video</th><th>Ürün</th><th>Kaynak</th><th>Durum</th><th>Son değişiklik</th></tr></thead>
      <tbody>${rows.map(r => html`<tr class="click" data-video=${r.slug} onClick=${() => go('/video/' + r.id)}><td>${r.kapak ? html`<img class="vkucuk" src=${kapakUrl(r.id, r.kapak)} alt="" loading="lazy" />` : html`<span class="vkucuk bos">${I.resim}</span>`}</td>
        <td data-l="Video"><a href=${'#/video/' + r.id} onClick=${e => e.stopPropagation()}><b>${r.baslik}</b></a><div class="small muted">${KAT[r.kategori] || 'Kategori seçilmedi'}${r.sure ? ' · ' + sureYaz(r.sure) : ''}</div></td>
        <td data-l="Ürün"><span class="code">${r.urunler.slice(0, 2).join(', ') || '—'}</span>${r.urunler.length > 2 && ` +${r.urunler.length - 2}`}</td><td data-l="Kaynak">${r.kaynak_tur === 'youtube' ? 'YouTube' : 'MP4'}</td>
        <td data-l="Durum"><${Rozet} r=${r} surum=${surum} />${r.durum === 'taslak' && html`<div class="small muted">${r.onayli ? 'Uzman onayı var' : r.bekleyen ? `${r.bekleyen} madde onay bekliyor` : 'Uzman onayı yok'}</div>`}</td><td data-l="Değişiklik" class="small">${zamanYaz(r.updated_at)}</td></tr>`)}</tbody></table></div>`
      : html`<${Bos} title=${data.rows.length ? 'Aramanıza uygun video yok' : 'Henüz video yok'}>${data.rows.length ? '' : 'Yeni video düğmesiyle YouTube bağlantısı veya MP4 ekleyin.'}</${Bos}>`}</div>`}
  </${Sayfa}>`;
}

// ---------- form dönüşümleri: liste alanları ekranda düz metin olarak düzenlenir ----------
const formaCevir = d => ({ ...d, sure_t: sureYaz(d.sure), anlatim_t: d.anlatim.join('\n\n'), guvenlik_t: d.guvenlik_notlari.join('\n'), kullanim_t: d.kullanim_alanlari.join('\n'), bekleyen_t: d.bekleyen.join('\n') });
const satirlar = (t, ayrac = /\n/) => String(t || '').split(ayrac).map(x => x.trim()).filter(Boolean);
const formdanAl = f => { const { sure_t, anlatim_t, guvenlik_t, kullanim_t, bekleyen_t, ...d } = f;
  return { ...d, sure: d.kaynak_tur === 'mp4' && d.dosya ? d.sure : sureYaz(d.sure) === sure_t ? d.sure : sureOku(sure_t), anlatim: satirlar(anlatim_t, /\n\s*\n/).map(x => x.replace(/\s*\n\s*/g, ' ')), guvenlik_notlari: satirlar(guvenlik_t), kullanim_alanlari: satirlar(kullanim_t), bekleyen: satirlar(bekleyen_t) }; };
// V1 kayıt dosyası (content/video/taslaklar/*.json) -> form. Video ve kapak ayrıca eklenir.
function kayittan(v) {
  if (!v || typeof v !== 'object' || !v.baslik) throw new Error('Bu dosya bir video kaydı değil.');
  const d = bosVideo(), m = a => (a || []).map(htmlMetin);
  for (const k of ['baslik', 'model', 'ozet', 'kart_metni', 'seo_baslik', 'seo_aciklama', 'kategori', 'urunler', 'renk_varyantlari', 'ilgili_urunler', 'temsili_animasyon', 'ana_sayfada']) if (v[k] != null) d[k] = v[k];
  Object.assign(d, { sure: v.medya?.sure || null, anlatim: m(v.anlatim), guvenlik_notlari: m(v.guvenlik_notlari), kullanim_alanlari: m(v.kullanim_alanlari), bekleyen: v.onay_bekleyenler || [], ic_not: v.ic_notlar || '', youtube: v.kaynak?.tur === 'youtube' ? v.kaynak.id : v.youtube || '',
    adimlar: (v.adimlar || []).map(a => ({ sn: a.sn, bitis: a.bitis, baslik: a.baslik, metin: htmlMetin(a.metin), uyari: htmlMetin(a.uyari) })), sss: (v.sss || []).map(([s, c]) => ({ s, c: htmlMetin(c) })) });
  return { d, slug: v.slug };
}

function UrunSec({ secili, onChange, urunler, etiket, id }) {
  const [q, setQ] = useState(''); const ad = useMemo(() => Object.fromEntries((urunler || []).map(u => [u.kod, u])), [urunler]);
  const son = useMemo(() => { const t = norm(q).split(/\s+/).filter(Boolean); return t.length ? (urunler || []).filter(u => !secili.includes(u.kod) && t.every(x => norm(u.kod + ' ' + u.ad).includes(x))).slice(0, 8) : []; }, [q, urunler, secili]);
  const ekle = k => { onChange([...secili, k]); setQ(''); };
  return html`<div class="f"><label class="lbl" for=${id}>${etiket}</label>${secili.length > 0 && html`<div class="chips">${secili.map(k => html`<span class="chip vsec" title=${ad[k]?.ad || ''}><b class="code">${k}</b><button type="button" class="vsil" aria-label=${k + ' kaldır'} onClick=${() => onChange(secili.filter(x => x !== k))}>×</button></span>`)}</div>`}
    <div class="combo"><input class="in" id=${id} placeholder="Ürün kodu veya adı yazın" autocomplete="off" value=${q} onInput=${e => setQ(e.target.value)} onKeyDown=${e => { if (e.key === 'Enter') { e.preventDefault(); if (son[0]) ekle(son[0].kod); } if (e.key === 'Escape') setQ(''); }} />
      ${son.length > 0 && html`<div class="list" role="listbox">${son.map((u, i) => html`<div class=${'opt' + (i ? '' : ' on')} role="option" data-kod=${u.kod} onClick=${() => ekle(u.kod)}><img src=${u.gorsel} alt="" /><span><b class="code">${u.kod}</b><small>${u.ad}</small></span></div>`)}</div>`}</div></div>`;
}
const Sayac = ({ v, az = 0, cok }) => { const n = (v || '').length; return html`<span class=${n > cok || (n && n < az) ? 'ferr' : 'fhint'}>${n} / ${az ? az + '–' : ''}${cok} karakter</span>`; };
const Kart = ({ b, id, children }) => html`<section class="card" id=${id}><div class="hd"><h2>${b}</h2></div><div class="bd frow">${children}</div></section>`;

function OnayPenceresi({ rec, onClose, onDone }) {
  const [f, set] = useState({ uzman: '', unvan: '', tarih: bugunISO(), beyan: false }), [busy, setBusy] = useState(false);
  const gonder = async () => { setBusy(true); try { onDone(await api('video.approve', { body: { id: rec.id, surum: rec.surum, ...f } })); toast('Uzman onayı kaydedildi', 'ok'); } catch (e) { hataGoster(e); setBusy(false); } };
  return html`<${Modal} title="Teknik uzman onayı" onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Vazgeç</button><button class="btn p" disabled=${busy || !f.beyan || !f.uzman || !f.unvan || !f.tarih} onClick=${gonder}>Onayı kaydet</button>`}><div class="frow">
    <p class="small muted" style="margin:0">Onay bu videoya ve sayfadaki teknik metne bağlıdır; biri değişirse yeniden onay gerekir. Uzmanın adı yalnızca panelde kalır, sitede yayımlanmaz.</p>
    <${Alan} label="Uzmanın adı soyadı" req><input class="in" value=${f.uzman} onInput=${e => set({ ...f, uzman: e.target.value })} /></${Alan}>
    <${Alan} label="Unvanı" req><input class="in" placeholder="ör. A sınıfı iş güvenliği uzmanı" value=${f.unvan} onInput=${e => set({ ...f, unvan: e.target.value })} /></${Alan}>
    <div class="f"><span class="lbl">Onay tarihi *</span><${TarihGirdi} label="Onay tarihi" value=${f.tarih} onChange=${tarih => set({ ...f, tarih })} /></div>
    <label class="chk"><input type="checkbox" checked=${f.beyan} onChange=${e => set({ ...f, beyan: e.target.checked })} /><span>Uzman videonun tamamını ve sayfa metnini inceledi, teknik içeriği onayladı.</span></label></div></${Modal}>`;
}

export function VideoSayfasi({ id }) {
  const yeni = id === 'yeni'; const [rec, setRec] = useState(null), [f, setF] = useState(yeni ? formaCevir(bosVideo()) : null), [slug, setSlug] = useState(''), [slugElle, setSlugElle] = useState(false), [kirli, setKirli] = useState(false), [err, setErr] = useState({}), [hata, setHata] = useState(null);
  const [busy, setBusy] = useState(''), [yuzde, setYuzde] = useState(null), [yt, setYt] = useState(null), [yerel, setYerel] = useState(null), [izle, setIzle] = useState(null), [onayAc, setOnayAc] = useState(false), [renk, setRenk] = useState({}), [surum, setSurum] = useState(null);
  const { data: ul } = useApi('video.urunler'), { data: liste } = useApi('videos'); const vref = useRef(), dosyaRef = useRef(), kapakRef = useRef(), kayitRef = useRef(), kirliRef = useRef(false), notRef = useRef(0);
  kirliRef.current = kirli;
  const al = r => { setRec(r); setF(formaCevir(r.data)); setSlug(r.slug); setSlugElle(true); setKirli(false); setErr({}); };
  const yukle = () => { setHata(null); api('video', { params: { id } }).then(al).catch(setHata); };
  useEffect(() => { if (!yeni) yukle(); siteSurumu().then(setSurum); const b = e => { if (kirliRef.current) e.preventDefault(); }; addEventListener('beforeunload', b); return () => removeEventListener('beforeunload', b); }, []);
  const s = d => { notRef.current++; setKirli(true); setF(x => ({ ...x, ...d })); };
  useEffect(() => { if (!f?.renk_varyantlari) return; for (const k of f.urunler) if (!renk[k]) api('video.renkler', { params: { kod: k } }).then(r => setRenk(x => ({ ...x, [k]: r }))).catch(() => {}); }, [f?.renk_varyantlari, f?.urunler]);
  useEffect(() => { setIzle(null); if (rec?.data.dosya && rec.depo !== false && !yerel) api('video.izle', { params: { id: rec.id } }).then(r => setIzle(r.url)).catch(() => {}); }, [rec?.data.dosya?.sha256, rec?.durum, yerel]);
  if (hata) return html`<${Sayfa} title="Video"><${Hata} e=${hata} retry=${yukle} /></${Sayfa}>`;
  if (!f) return html`<${Sayfa} title="Video"><${Yukleniyor} /></${Sayfa}>`;
  const veri = formdanAl(f), depo = liste?.ayar.depo;
  const engel = yayinEngelleri(veri, kirli ? rec?.onay : rec?.onay).concat((rec?.engeller || []).filter(e => e.alan === 'renk_varyantlari'));

  const kaydet = async sessiz => {
    const no = notRef.current;
    try {
      const r = await api('video.save', { body: { id: rec?.id, surum: rec?.surum, slug, data: veri } });
      if (!rec) history.replaceState(null, '', '#/video/' + r.id);
      if (no === notRef.current) al(r); else { setRec(r); setErr({}); }   // kayıt sürerken yazılanlar korunur
      if (r.onay_dustu) toast('Teknik içerik değişti: uzman onayı kaldırıldı', 'err'); else if (!sessiz) toast('Kaydedildi', 'ok');
      return r;
    } catch (e) { setErr(e.fields || {}); hataGoster(e); return null; }
  };
  const isle = (ad, fn) => async (...a) => { if (busy) return; setBusy(ad); try { await fn(...a); } catch (e) { hataGoster(e); } finally { setBusy(''); setYuzde(null); } };
  const kayitli = async () => rec && !kirli ? rec : kaydet(true);
  const kaydetBtn = isle('kaydet', () => kaydet());
  const mp4Sec = isle('dosya', async dosya => {
    if (!dosya) return; const b = await mp4Oku(dosya); const r = await kayitli(); if (!r) return;
    const sha256 = await dosyaOzeti(dosya), g = { id: r.id, sha256, boyut: dosya.size }; setYuzde(0);
    const i = await api('video.upload', { body: g }); if (!i.var) await depoyaYukle(i, dosya, setYuzde);
    const y = await api('video.upload.done', { body: { ...g, ad: dosya.name, sure: b.sure, genislik: b.genislik, yukseklik: b.yukseklik } }); al(y); setYerel(b.url);
    toast(y.onay_dustu ? 'Video değişti: uzman onayı kaldırıldı' : 'Video yüklendi', y.onay_dustu ? 'err' : 'ok'); if (!b.hizli) toast('Video çalışır ama geç açılabilir: dışa aktarırken “web için hızlı başlat” seçeneğini kullanın.');
  });
  const kapakGonder = isle('kapak', async uret => { const k = await uret(); const r = await kayitli(); if (!r) return; al(await api('video.cover', { body: { id: r.id, ...k } })); toast('Kapak kaydedildi', 'ok'); });
  const ytDenetle = isle('yt', async () => { setYt(null); setYt(await api('video.youtube', { body: { url: f.youtube } })); });
  const yayinla = isle('yayin', async () => {
    if (!await onayla({ title: 'Video yayınlansın mı?', ok: 'Yayınla', text: `“${rec.data.baslik}” ${rec.kapsam.length ? `${rec.kapsam.length} ürün sayfasında, ` : ''}Video Merkezi’nde${rec.data.ana_sayfada ? ', ana sayfada (en yeni 4 video)' : ''} ve sitemap’te herkese açık olacak.` })) return;
    const r = await api('video.publish', { body: { id: rec.id, surum: rec.surum } }); al(r); toast(r.site.mesaj, r.site.durum === 'basladi' ? 'ok' : r.site.durum === 'hata' ? 'err' : ''); });
  const kaldir = isle('yayin', async () => {
    if (!await onayla({ title: 'Yayından kaldırılsın mı?', ok: 'Yayından kaldır', danger: true, text: 'Video sayfası ve ürün sayfalarındaki bölüm siteden kaldırılır, kayıt taslak olarak kalır.' + (rec.data.kaynak_tur === 'youtube' ? ' Video YouTube’da görünmeye devam eder.' : ' MP4 dosyası hemen erişime kapanır.') })) return;
    const r = await api('video.unpublish', { body: { id: rec.id } }); al(r); toast(r.site.mesaj, r.site.durum === 'hata' ? 'err' : ''); });
  const silBtn = isle('sil', async () => { if (!await onayla({ title: 'Video kaydı silinsin mi?', ok: 'Sil', danger: true, text: `“${rec.data.baslik}” ve yüklenen MP4 dosyası silinir. Bu işlem geri alınamaz.` })) return; await api('video.delete', { body: { id: rec.id } }); toast('Silindi'); setKirli(false); go('/videolar'); });
  const onayKaldir = isle('onay', async () => { al(await api('video.unapprove', { body: { id: rec.id } })); toast('Onay kaldırıldı'); });
  const iceAl = async dosya => { try { const { d, slug: sl } = kayittan(JSON.parse(await dosya.text())); setF(formaCevir(d)); setSlug(sl || slugYap(d.baslik)); setSlugElle(true); setKirli(true); notRef.current++; toast('Kayıt alındı. Videoyu ve kapağı ekleyip kaydedin.', 'ok'); } catch (e) { toast(e instanceof SyntaxError ? 'Dosya okunamadı.' : e.message, 'err'); } };

  const A = (k, l, o = {}) => html`<${Alan} label=${l} req=${o.req} err=${err[k]} hint=${o.hint}>${o.satir ? html`<textarea class="in" rows=${o.satir} data-alan=${k} value=${f[k]} onInput=${e => s({ [k]: e.target.value })}></textarea>` : html`<input class="in" data-alan=${k} placeholder=${o.ph || ''} value=${f[k]} onInput=${e => s({ [k]: e.target.value, ...(k === 'baslik' && !slugElle ? (setSlug(slugYap(e.target.value)), {}) : {}) })} />`}${o.ek}</${Alan}>`;
  const Onay = (k, l) => html`<label class="chk"><input type="checkbox" data-alan=${k} checked=${f[k]} onChange=${e => s({ [k]: e.target.checked })} /><span>${l}</span></label>`;
  const dizi = (k, i, d) => s({ [k]: f[k].map((x, j) => j === i ? { ...x, ...d } : x) }), cikar = (k, i) => s({ [k]: f[k].filter((_, j) => j !== i) });
  const aile = f.renk_varyantlari ? [...new Set(f.urunler.flatMap(k => renk[k]?.kodlar || []))].filter(k => !f.urunler.includes(k)) : [], farkli = f.renk_varyantlari ? f.urunler.flatMap(k => renk[k]?.farkli || []) : [];
  const digerleri = (liste?.rows || []).filter(r => r.id !== rec?.id), oynat = yerel || izle, yayinda = rec?.durum === 'yayinda';

  return html`<${Sayfa} title=${rec?.data.baslik || 'Yeni video'} crumb=${html`<a href="#/videolar">Video Yönetimi</a>`} actions=${html`
      ${yeni && !rec && html`<button class="btn" onClick=${() => kayitRef.current.click()}>${I.indir} Kayıt dosyası al</button><input type="file" hidden accept="application/json,.json" ref=${kayitRef} data-kayit onChange=${e => { if (e.target.files[0]) iceAl(e.target.files[0]); e.target.value = ''; }} />`}
      <button class="btn d" disabled=${!!busy || !kirli} data-kaydet onClick=${kaydetBtn}>${I.kaydet} ${busy === 'kaydet' ? 'Kaydediliyor…' : kirli ? 'Kaydet' : 'Kaydedildi'}</button>`}>
  <div class="split vform"><div class="grid">
    <${Kart} b="Temel bilgiler">
      ${A('baslik', 'Başlık', { req: true, ph: 'ör. BD-D01 Şalter Kilidi Nasıl Takılır?' })}
      <${Alan} label="Sayfa adresi" err=${err.slug} hint=${rec?.slug_kilitli ? 'Yayınlanan videonun adresi değişmez.' : 'Başlıktan otomatik oluşur.'}><span class="row" style="gap:4px"><span class="small muted">/videolar/</span><input class="in" data-alan="slug" disabled=${rec?.slug_kilitli} value=${slug} onInput=${e => { setSlug(e.target.value); setSlugElle(true); setKirli(true); notRef.current++; }} onBlur=${e => setSlug(slugYap(e.target.value))} /></span></${Alan}>
      <div class="grid g2"><${Alan} label="Kategori" req err=${err.kategori}><select class="in" data-alan="kategori" value=${f.kategori} onChange=${e => s({ kategori: e.target.value })}><option value="">Seçin</option>${KATEGORILER.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></${Alan}>
      ${A('model', 'Kısa model kodu', { ph: 'ör. BD-G01', hint: 'Kartta görünür. Boşsa ilk ürün kodu yazılır.' })}</div>
      ${A('ozet', 'Açıklama', { req: true, satir: 3, hint: 'Sayfadaki kısa özet ve Google video açıklaması.' })}
      ${A('kart_metni', 'Kart metni', { hint: 'Listelerde görünen tek cümle. Boşsa açıklama kullanılır.' })}
    </${Kart}>
    <${Kart} b="Video" id="v-kaynak">
      <div class="seg" role="group" aria-label="Video kaynağı">${[['youtube', 'YouTube bağlantısı'], ['mp4', 'MP4 yükle']].map(([k, l]) => html`<button type="button" class=${f.kaynak_tur === k ? 'on' : ''} aria-pressed=${f.kaynak_tur === k} data-kaynak=${k} onClick=${() => s({ kaynak_tur: k })}>${l}</button>`)}</div>
      ${f.kaynak_tur === 'youtube' ? html`<div class="row" style="align-items:flex-end"><div style="flex:1">${A('youtube', 'YouTube bağlantısı', { ph: 'https://www.youtube.com/watch?v=…' })}</div><button class="btn" type="button" disabled=${!!busy || !f.youtube} onClick=${ytDenetle}>${busy === 'yt' ? 'Bakılıyor…' : 'Doğrula'}</button></div>
        ${yt && html`<div class=${yt.durum === 'tamam' ? 'decided' : 'warn'} role="status">${yt.durum === 'tamam' ? I.tamam : I.uyari}<span>${yt.durum === 'tamam' ? `${yt.baslik} — ${yt.kanal}${yt.kanal_adresi && yt.kanal_adresi !== YT_KANAL ? ' (kendi kanalınız değil)' : ''}` : yt.mesaj}</span></div>`}
        <${Alan} label="Video süresi" req err=${err.sure} hint="Dakika:saniye, ör. 1:15"><input class="in" style="max-width:140px" data-alan="sure" placeholder="0:29" value=${f.sure_t} onInput=${e => s({ sure_t: e.target.value })} /></${Alan}>
        <p class="small muted" style="margin:0">Oynatıcı yalnızca ziyaretçi oynat düğmesine basınca YouTube’dan yüklenir.${ytKimlik(f.youtube) && html` <a href=${'https://www.youtube.com/watch?v=' + ytKimlik(f.youtube)} target="_blank" rel="noopener">Videoyu YouTube’da aç</a>`}</p>`
      : html`${depo === false ? html`<div class="warn">${I.uyari}<span>MP4 yükleme kapalı: video deposu tanımlı değil. Şimdilik YouTube bağlantısı kullanın.</span></div>` : html`
        <button type="button" class="drop" disabled=${!!busy} onClick=${() => dosyaRef.current.click()} onDragOver=${e => e.preventDefault()} onDrop=${e => { e.preventDefault(); mp4Sec(e.dataTransfer.files[0]); }}>${I.talep}<b>${yuzde !== null ? `Yükleniyor… %${yuzde}` : busy === 'dosya' ? 'Dosya hazırlanıyor…' : f.dosya ? 'Videoyu değiştir' : 'MP4 dosyasını seçin veya bırakın'}</b><span class="small muted">H.264, yatay, en çok 200 MB</span>${yuzde !== null && html`<progress max="100" value=${yuzde}></progress>`}</button>
        <input type="file" hidden accept="video/mp4,.mp4" ref=${dosyaRef} data-mp4 onChange=${e => { mp4Sec(e.target.files[0]); e.target.value = ''; }} />`}
        ${f.dosya && html`<div class="small muted">${f.dosya.ad} · ${(f.dosya.boyut / 1048576).toFixed(1).replace('.', ',')} MB · ${sureYaz(f.sure)} · ${f.genislik}×${f.yukseklik}</div>`}
        ${oynat && html`<video class="vizle" ref=${vref} src=${oynat} crossorigin=${yerel ? null : 'anonymous'} controls playsinline preload="metadata"></video>`}
        ${A('youtube', 'YouTube kopyası (isteğe bağlı)', { ph: 'https://www.youtube.com/watch?v=…', hint: 'Sayfaya “YouTube’da izle” bağlantısı ekler.' })}`}
      <${Alan} label="Müzik ve ses hakkı" req err=${err.ses}><select class="in" data-alan="ses" value=${f.ses} onChange=${e => s({ ses: e.target.value })}>${SES.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></${Alan}>
      ${Onay('temsili_animasyon', 'Temsili animasyon: sayfada “eksiksiz prosedür değildir, eğitimin yerine geçmez” uyarısı gösterilsin')}
    </${Kart}>
    <${Kart} b="Kapak görseli" id="v-kapak">
      ${rec?.data.kapak ? html`<img class="vkapak" src=${kapakUrl(rec.id, rec.data.kapak.kapak)} alt="Kapak önizlemesi" width="1280" height="720" />` : html`<p class="small muted" style="margin:0">Yatay (16:9), en az 1200 piksel genişliğinde bir görsel seçin. Boyutlar otomatik hazırlanır.</p>`}
      <div class="btns"><button class="btn" type="button" disabled=${!!busy} onClick=${() => kapakRef.current.click()}>${I.resim} ${busy === 'kapak' ? 'Hazırlanıyor…' : rec?.data.kapak ? 'Kapağı değiştir' : 'Görsel seç'}</button>
        ${f.kaynak_tur === 'mp4' && oynat && html`<button class="btn" type="button" disabled=${!!busy} onClick=${() => kapakGonder(() => kapakKareden(vref.current))}>Videodaki kareyi kullan</button>`}</div>
      <input type="file" hidden accept="image/jpeg,image/png,image/webp" ref=${kapakRef} data-kapak onChange=${e => { const d = e.target.files[0]; e.target.value = ''; if (d) kapakGonder(() => kapakGorselden(d)); }} />
    </${Kart}>
    <${Kart} b="Ürünler">
      <${UrunSec} id="v-urun" etiket="Videodaki ürün kodları *" secili=${f.urunler} urunler=${ul?.items} onChange=${urunler => s({ urunler })} />${err.urunler && html`<span class="ferr">${err.urunler}</span>`}
      ${Onay('renk_varyantlari', 'Aynı modelin diğer renklerinin sayfalarında da göster')}
      ${f.renk_varyantlari && (farkli.length ? html`<div class="warn">${I.uyari}<span>${farkli.join(', ')} teknik olarak farklı; ortak video kullanılamaz.</span></div>` : html`<span class="small muted" data-aile>${aile.length ? `Ayrıca gösterilecek: ${aile.join(', ')}` : 'Bu ürünün renk varyantı yok.'}</span>`)}
      <${UrunSec} id="v-ilgili" etiket="İlgili ürünler (isteğe bağlı)" secili=${f.ilgili_urunler} urunler=${ul?.items} onChange=${ilgili_urunler => s({ ilgili_urunler })} />
      ${digerleri.length > 0 && html`<fieldset class="vset"><legend class="lbl">İlgili videolar</legend>${digerleri.map(r => html`<label class="chk"><input type="checkbox" checked=${f.ilgili_videolar.includes(r.slug)} onChange=${e => s({ ilgili_videolar: e.target.checked ? [...f.ilgili_videolar, r.slug] : f.ilgili_videolar.filter(x => x !== r.slug) })} /><span>${r.baslik}${r.durum === 'taslak' ? ' (taslak; yayınlanınca görünür)' : ''}</span></label>`)}</fieldset>`}
      ${Onay('ana_sayfada', 'Ana sayfada göster (en yeni 4 video)')}
    </${Kart}>
    <${Kart} b="Sayfa içeriği">
      <p class="small muted" style="margin:0">Yalnızca videoda ve katalogda olan bilgiyi yazın. Bağlantı eklemek için: [görünen yazı](/blog/sayfa-adresi/)</p>
      ${A('anlatim_t', 'Videoda ne anlatılıyor?', { req: true, satir: 6, hint: 'Paragrafları boş satırla ayırın.' })}
      <div class="f"><span class="lbl">Kullanım adımları</span>${f.adimlar.map((a, i) => html`<div class="vsatir" key=${i}><div class="row wrap"><input class="in vsn" type="number" step="0.5" min="0" aria-label=${`${i + 1}. adım başlangıç saniyesi`} value=${a.sn} onInput=${e => dizi('adimlar', i, { sn: e.target.value === '' ? 0 : +e.target.value })} /><span class="small muted">–</span><input class="in vsn" type="number" step="0.5" min="0" aria-label=${`${i + 1}. adım bitiş saniyesi`} value=${a.bitis} onInput=${e => dizi('adimlar', i, { bitis: e.target.value === '' ? 0 : +e.target.value })} /><span class="small muted">sn</span>
          <input class="in" style="flex:1;min-width:160px" placeholder="Adım başlığı" aria-label=${`${i + 1}. adım başlığı`} value=${a.baslik} onInput=${e => dizi('adimlar', i, { baslik: e.target.value })} /><button class="ic" type="button" aria-label=${`${i + 1}. adımı sil`} onClick=${() => cikar('adimlar', i)}>${I.cop}</button></div>
          <textarea class="in" rows="2" placeholder="Açıklama" aria-label=${`${i + 1}. adım açıklaması`} value=${a.metin} onInput=${e => dizi('adimlar', i, { metin: e.target.value })}></textarea><textarea class="in" rows="1" placeholder="Güvenlik uyarısı (isteğe bağlı)" aria-label=${`${i + 1}. adım uyarısı`} value=${a.uyari || ''} onInput=${e => dizi('adimlar', i, { uyari: e.target.value })}></textarea></div>`)}
        ${err.adimlar && html`<span class="ferr">${err.adimlar}</span>`}<div><button class="btn s" type="button" onClick=${() => s({ adimlar: [...f.adimlar, { sn: f.adimlar.at(-1)?.bitis || 0, bitis: (f.adimlar.at(-1)?.bitis || 0) + 5, baslik: '', metin: '', uyari: '' }] })}>${I.arti} Adım ekle</button></div></div>
      ${A('guvenlik_t', 'Güvenlik uyarıları', { satir: 3, hint: 'Her satır bir madde.' })}${A('kullanim_t', 'Kullanım alanları', { satir: 3, hint: 'Her satır bir madde. Yalnızca katalogda doğrulanmış alanlar.' })}
      <div class="f"><span class="lbl">Sık sorulan sorular</span>${f.sss.map((x, i) => html`<div class="vsatir" key=${i}><div class="row"><input class="in" placeholder="Soru" aria-label=${`${i + 1}. soru`} value=${x.s} onInput=${e => dizi('sss', i, { s: e.target.value })} /><button class="ic" type="button" aria-label=${`${i + 1}. soruyu sil`} onClick=${() => cikar('sss', i)}>${I.cop}</button></div><textarea class="in" rows="2" placeholder="Yanıt" aria-label=${`${i + 1}. yanıt`} value=${x.c} onInput=${e => dizi('sss', i, { c: e.target.value })}></textarea></div>`)}
        ${err.sss && html`<span class="ferr">${err.sss}</span>`}<div><button class="btn s" type="button" onClick=${() => s({ sss: [...f.sss, { s: '', c: '' }] })}>${I.arti} Soru ekle</button></div></div>
    </${Kart}>
    <${Kart} b="SEO">
      ${A('seo_baslik', 'SEO başlığı', { req: true, ek: html`<${Sayac} v=${f.seo_baslik} cok=${70} />` })}${A('seo_aciklama', 'SEO açıklaması', { req: true, satir: 3, ek: html`<${Sayac} v=${f.seo_aciklama} az=${110} cok=${160} />` })}
      <div class="vgoogle" aria-label="Google sonucu önizlemesi"><small>www.koseisguvenligi.com › videolar › ${slug || '…'}</small><b>${f.seo_baslik || 'SEO başlığı'} | Köse İş Güvenliği</b><span>${f.seo_aciklama || 'SEO açıklaması burada görünür.'}</span></div>
    </${Kart}>
    <${Kart} b="Yalnızca panelde kalan notlar">${A('bekleyen_t', 'Onay bekleyen maddeler', { satir: 3, hint: 'Her satır bir madde. Liste boşalmadan uzman onayı ve yayın yapılamaz.' })}${A('ic_not', 'İç not', { satir: 2, hint: 'Sitede ve herkese açık depoda yer almaz.' })}</${Kart}>
  </div>
  <aside class="stick grid" aria-label="Yayın durumu"><div class="card"><div class="hd"><h2>Durum</h2></div><div class="bd frow">
      <${Rozet} r=${rec || { durum: 'taslak', slug: '' }} surum=${surum} />
      ${rec?.yayin_tarihi && html`<span class="small muted">İlk yayın: ${tarihYaz(rec.yayin_tarihi)}</span>`}
      ${rec?.onay ? html`<div class="decided">${I.tamam}<span>Uzman onayı: ${rec.onay.uzman}, ${rec.onay.unvan} (${tarihYaz(rec.onay.tarih)})</span></div>${!yayinda && html`<button class="btn s" disabled=${!!busy} onClick=${onayKaldir}>Onayı kaldır</button>`}` : html`<button class="btn" data-onay disabled=${!!busy || !rec || kirli || engel.some(e => !['onay', 'ses', 'kapak', 'seo_baslik', 'seo_aciklama'].includes(e.alan))} onClick=${() => setOnayAc(true)}>${I.kalkan} Uzman onayını kaydet</button>`}
      ${engel.length > 0 && html`<div><span class="lbl">Yayından önce tamamlanacaklar</span><ul class="veksik" data-engel>${engel.map(e => html`<li key=${e.alan + e.mesaj}>${e.mesaj}</li>`)}</ul></div>`}
      ${kirli && html`<div class="warn">${I.uyari}<span>Kaydedilmemiş değişiklik var.</span></div>`}
      <button class="btn p" data-yayinla disabled=${!!busy || kirli || !rec || engel.length > 0 || (yayinda && !rec.degisti)} onClick=${yayinla}>${busy === 'yayin' ? 'İşleniyor…' : yayinda ? 'Değişiklikleri yayınla' : 'Yayınla'}</button>
      ${yayinda && html`<a class="btn" href=${`/videolar/${rec.slug}/`} target="_blank" rel="noopener">${I.goz} Sitede aç</a><button class="btn danger" disabled=${!!busy} onClick=${kaldir}>Yayından kaldır</button>`}
      ${rec && !yayinda && html`<button class="btn danger s" disabled=${!!busy} onClick=${silBtn}>${I.cop} Kaydı sil</button>`}
      ${rec?.kapsam.length > 0 && html`<details class="small"><summary>${rec.kapsam.length} ürün sayfasında gösterilir</summary><div class="code" style="margin-top:6px;word-break:break-word">${rec.kapsam.join(', ')}</div></details>`}
  </div></div></aside></div>
  ${onayAc && html`<${OnayPenceresi} rec=${rec} onClose=${() => setOnayAc(false)} onDone=${r => { al(r); setOnayAc(false); }} />`}
  </${Sayfa}>`;
}
