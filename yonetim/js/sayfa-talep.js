import { html, useState, useEffect, useRef, useMemo, api, useApi, Sayfa, Yukleniyor, Hata, Modal, Alan, Bos, I, go, toast, hataGoster, zamanYaz, onayla } from './ui.js';
import { PARA_BIRIMLERI, PARA_AD } from './hesap.js';
import { katalogYukle, katalogAra } from './katalog.js';
import { MusteriSec } from './sayfa-musteri.js';

const TUR = { birebir: 'Birebir kod', muadil: 'Muadil önerisi', belirsiz: 'Emin değil', yok: 'Eşleşme yok' };
const KARAR = { onaylandi: 'Birebir onaylandı', muadil_onaylandi: 'Muadil olarak onaylandı', manuel: 'Elle seçildi', haric: 'Teklife alınmayacak' };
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

    <div class="card mt"><div class="hd"><h2>Talepler</h2></div>
      ${error ? html`<div class="bd ferr">${error.message}</div>` : !data ? html`<div class="bd muted">Yükleniyor…</div>` : data.rows.length ? html`<div class="tbl-wrap"><table class="tbl resp">
        <thead><tr><th>Talep</th><th>Müşteri</th><th>Yüklenme</th><th class="r">Satır</th><th>Durum</th></tr></thead>
        <tbody>${data.rows.map(r => html`<tr class="click" onClick=${() => go('/talep/' + r.id)}>
          <td data-l="Talep"><b>${r.title || r.filename}</b>${r.filename && r.title !== r.filename && html`<div class="small muted">${r.filename}</div>`}</td>
          <td data-l="Müşteri">${r.company || html`<span class="muted">Seçilmedi</span>`}</td>
          <td data-l="Yüklenme">${zamanYaz(r.created_at)}</td>
          <td class="r num" data-l="Satır">${r.satir}${r.bekleyen && r.status === 'inceleniyor' ? html` <span class="badge b-revizyon">${r.bekleyen} bekliyor</span>` : ''}</td>
          <td data-l="Durum">${r.status === 'teklife_donustu' ? html`<span class="badge b-onaylandi">Teklife dönüştü</span>` : r.status === 'arsiv' ? html`<span class="badge">Arşiv</span>` : html`<span class="badge b-iletildi">İnceleniyor</span>`}</td></tr>`)}</tbody></table></div>`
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

function Satir({ l, kilit, onKarar }) {
  const [sec, setSec] = useState(l.chosen_code || l.suggestion || l.candidates[0]?.code || null);
  const [qty, setQty] = useState(l.qty != null ? String(Number(l.qty)) : '');
  const [kat, setKat] = useState(false);
  const karar = (decision, code) => onKarar(l, { decision, code: code || sec, qty: qty || null });
  const karari = l.decision !== 'bekliyor';
  const secili = l.candidates.find(c => c.code === sec);
  return html`<div class="ln" id=${'satir-' + l.position}>
    <div class="lh"><span class="no">${l.position}</span>
      <div style="flex:1;min-width:0"><div class="raw">${l.raw}</div>
        <div class="row wrap small" style="margin-top:6px;gap:8px">
          <span class=${'badge b-' + l.match_kind}>${TUR[l.match_kind]}</span>
          ${l.match_kind !== 'yok' && html`<span class="conf" style=${`--c:${renk(l.confidence)}`} title="Eşleşme güven düzeyi"><span class="m"><i style=${`width:${l.confidence}%`}></i></span>%${l.confidence} güven</span>`}
          ${l.req_code && html`<span class="muted">Talep kodu: <span class="code">${l.req_code}</span></span>`}
        </div></div>
      <label class="f" style="width:92px"><span>Adet</span><input class="in num" inputmode="decimal" disabled=${kilit} value=${qty} placeholder="—" onInput=${e => setQty(e.target.value)} /></label>
    </div>
    <div class="lb">
      ${l.warnings.map(w => html`<div class="warn">${I.uyari}<span>${w}</span></div>`)}
      ${karari ? html`<div class=${'decided' + (l.decision === 'haric' ? ' x' : '')} style="margin-top:8px">${l.decision === 'haric' ? I.x : I.tamam}
          <span style="flex:1">${KARAR[l.decision]}${l.chosen_code ? html`: <span class="code">${l.chosen_code}</span>` : ''}</span>
          ${!kilit && html`<button class="btn s" onClick=${() => karar('bekliyor')}>Geri al</button>`}</div>`
      : html`
        ${l.candidates.length ? html`<div class="cands" role="radiogroup" aria-label="Önerilen ürünler">${l.candidates.map(c => html`<label class=${'cand' + (sec === c.code ? ' on' : '')}>
          <input type="radio" name=${'c' + l.id} checked=${sec === c.code} onChange=${() => setSec(c.code)} />
          <img src=${c.img} alt="" loading="lazy" />
          <div style="min-width:0"><span class="code">${c.code}</span> <span class="small">${c.name}</span>
            <div class="small muted">${c.type}${c.reasons.length ? ' · ' + c.reasons.join(', ') : ''}</div>
            ${c.warnings.length > 0 && c.code !== l.suggestion && html`<div class="small" style="color:var(--warn)">${c.warnings.join(' · ')}</div>`}</div>
          <span class="sc conf" style=${`--c:${renk(c.score)}`}><span class="m"><i style=${`width:${c.score}%`}></i></span>%${c.score}</span></label>`)}</div>` : ''}
        ${!kilit && html`<div class="btns mt">
          ${l.match_kind === 'birebir' && sec === l.suggestion && html`<button class="btn ok s" onClick=${() => karar('onaylandi', l.suggestion)}>${I.tamam} Birebir onayla</button>`}
          ${sec && (l.match_kind !== 'birebir' || sec !== l.suggestion) && html`<button class="btn s" style="border-color:#e8c48a;background:var(--warn-50);color:#7a4600"
              onClick=${() => karar('muadil_onaylandi')}>Muadil olarak onayla${secili?.warnings?.length ? ' (uyarıları kontrol ettim)' : ''}</button>`}
          <button class="btn s" onClick=${() => setKat(true)}>${I.ara} Katalogdan seç</button>
          <button class="btn g s" onClick=${() => karar('haric')}>Teklife alma</button>
        </div>`}`}
    </div>
    ${kat && html`<${KatalogSecici} baslangic=${l.req_code || ''} onClose=${() => setKat(false)} onSec=${code => { setKat(false); setSec(code); karar('manuel', code); }} />`}
  </div>`;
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
  const say = k => r.lines.filter(l => l.match_kind === k).length;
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
  const lines = r.lines.filter(l => !filtre || (filtre === 'bekliyor' ? l.decision === 'bekliyor' : l.match_kind === filtre));
  return html`<${Sayfa} title=${r.title || r.filename || 'Talep'} crumb=${html`<a href="#/talepler">Talep analizi</a> · ${zamanYaz(r.created_at)}`}
    actions=${html`${r.has_file && html`<a class="btn" href=${'/api/admin/?r=request.file&id=' + r.id}>${I.indir} Orijinal dosya</a>`}
      ${r.quote_id && html`<a class="btn d" href=${'#/teklif/' + r.quote_id}>${I.teklif} Teklife git</a>`}`}>
    ${r.ocr && html`<div class="tag-ro">${I.uyari}<span>Bu liste taranmış belgeden <b>yerel OCR</b> ile okundu. Kodlar ve adetler yanlış okunmuş olabilir; her satırı asıl belgeyle karşılaştırıp tek tek onaylayın. Toplu onay kapalıdır.</span></div>`}
    <div class="split">
      <div>
        <div class="row wrap mb">
          ${[['', `Tümü (${r.lines.length})`], ['bekliyor', `Karar bekleyen (${bekleyen})`], ['birebir', `Birebir (${say('birebir')})`], ['muadil', `Muadil (${say('muadil')})`], ['belirsiz', `Emin değil (${say('belirsiz')})`], ['yok', `Eşleşme yok (${say('yok')})`]]
            .map(([k, l]) => html`<button class=${'chip' + (filtre === k ? ' on' : '')} onClick=${() => setFiltre(k)}>${l}</button>`)}
        </div>
        ${lines.map(l => html`<${Satir} key=${l.id + l.decision} l=${l} kilit=${kilit} onKarar=${karar} />`)}
        ${!lines.length && html`<div class="card"><${Bos} title="Bu filtrede satır yok" /></div>`}
      </div>
      <div class="stick">
        <div class="card"><div class="hd"><h2>Özet</h2></div><div class="bd frow">
          ${kilit ? html`<div><span class="lbl">Müşteri</span><div><b>${r.company}</b></div></div>` : html`<${MusteriSec} value=${r.customer_id ? { id: r.customer_id, company: r.company } : null} onChange=${musteri} />`}
          <dl class="dl"><dt>Satır</dt><dd>${r.lines.length}</dd><dt>Birebir kod</dt><dd>${say('birebir')}</dd><dt>Muadil önerisi</dt><dd>${say('muadil')}</dd>
            <dt>Emin değil / yok</dt><dd>${say('belirsiz') + say('yok')}</dd><dt>Onaylanan</dt><dd style="color:var(--ok)">${onayli}</dd><dt>Karar bekleyen</dt><dd style=${bekleyen ? 'color:var(--warn)' : ''}>${bekleyen}</dd></dl>
          ${!kilit && html`
            <button class="btn ok" disabled=${!topluAday} onClick=${toplu}>${I.tamam} Uyarısız ${topluAday} birebir eşleşmeyi onayla</button>
            <div class="hr" style="margin:4px 0"></div>
            <div class="f"><span>Teklif para birimi</span><div class="seg">${PARA_BIRIMLERI.map(p => html`<button class=${para === p ? 'on' : ''} onClick=${() => setPara(p)}>${PARA_AD[p]}</button>`)}</div></div>
            <button class="btn p" disabled=${busy || !onayli || !r.customer_id} onClick=${donustur}>${I.teklif} ${onayli} onaylı satırla teklif oluştur</button>
            ${!r.customer_id && html`<span class="small" style="color:var(--warn)">Teklif oluşturmak için müşteri seçin.</span>`}
            <span class="small muted">Onaylanmamış satırlar teklife aktarılmaz. Muadil satırlar teklifte "Muadil öneri" olarak işaretlenir.</span>`}
          ${kilit && r.status === 'teklife_donustu' && html`<span class="small muted">Bu talep teklife dönüştürüldü; satırlar kilitlendi.</span>`}
        </div></div>
      </div>
    </div>
  </${Sayfa}>`;
}
