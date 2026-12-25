// Teknik ürün bilgi tabanı: kontrol, düzeltme, onay ve eşleştirme denemesi
import { html, useState, useEffect, useMemo, api, useApi, Sayfa, Yukleniyor, Hata, Bos, I, go, toast, hataGoster, zamanYaz, onayla, debounce } from './ui.js';
import { OZELLIKLER, OZAD, ozDeger, AILE_AD } from './urunbilgi-ortak.js';

const FILTRE = [['', 'Tümü'], ['inceleme', 'İnceleme gereken'], ['eksik', 'Eksik bilgi'], ['celiski', 'Kaynakta çelişki'], ['onayli', 'Doğrulanmış'], ['duzeltilmis', 'Düzeltilmiş'], ['uretici', 'Üretici bilgisi onay bekliyor'], ['varyant', 'Varyant farkı bilinmiyor'], ['degisen', 'Son 30 günde değişen']];

export function UrunBilgi() {
  const [f, setF] = useState({ q: '', aile: '', f: '' });
  const [qd, setQd] = useState('');
  const setQ = useMemo(() => debounce(v => setQd(v), 250), []);
  const { data, error, reload } = useApi('kb.list', { q: qd, aile: f.aile, f: f.f });
  return html`<${Sayfa} title="Ürün bilgi tabanı" crumb="Eşleştirmede kullanılan teknik bilgiler · ürün sayfalarından otomatik">
    ${data && html`<div class="grid g5 mb">
      ${[['Ürün', data.ozet.urun, ''], ['Varyant kodu', data.ozet.varyant, ''], ['Beklenen bilgileri tam', data.ozet.eksiksiz, ''], ['Eksik bilgili', data.ozet.eksik, 'eksik'], ['İnceleme gereken', data.ozet.inceleme, 'inceleme']]
        .map(([l, v, k]) => html`<button class="card kpi" style="text-align:left;cursor:pointer" onClick=${() => k && setF({ ...f, f: k })}><small><i></i>${l}</small><b>${v}</b><span>${k ? 'Listele' : ''}</span></button>`)}
    </div>`}
    <${Deneme} />
    <div class="bar mt">
      <div class="search">${I.ara}<input class="in" type="search" placeholder="Kod veya ürün adı" aria-label="Ürün ara" value=${f.q} onInput=${e => { setF({ ...f, q: e.target.value }); setQ(e.target.value); }} /></div>
      <select class="in" style="width:auto" aria-label="Ürün ailesi" value=${f.aile} onChange=${e => setF({ ...f, aile: e.target.value })}>
        <option value="">Tüm aileler</option>${Object.entries(AILE_AD).map(([k, v]) => html`<option value=${k}>${v}</option>`)}</select>
    </div>
    <div class="chips mb">${FILTRE.map(([k, l]) => html`<button class=${'chip' + (f.f === k ? ' on' : '')} onClick=${() => setF({ ...f, f: k })}>${l}</button>`)}</div>
    ${error ? html`<${Hata} e=${error} retry=${reload} />` : !data ? html`<${Yukleniyor} />` : html`<div class="card">${data.rows.length ? html`<div class="tbl-wrap"><table class="tbl resp kbt">
      <thead><tr><th></th><th>Kod</th><th>Ürün</th><th>Aile / alt tip</th><th class="r">Özellik</th><th class="r">Varyant</th><th>Durum</th></tr></thead>
      <tbody>${data.rows.map(r => html`<tr class="click" onClick=${() => go('/urun-bilgi/' + encodeURIComponent(r.kod))}>
        <td><img src=${r.gorsel} alt="" loading="lazy" /></td><td data-l="Kod"><span class="code">${r.kod}</span></td><td data-l="Ürün">${r.ad}</td>
        <td data-l="Aile" class="small">${AILE_AD[r.aile] || r.aile}<div class="muted">${r.alt_kategori}</div></td>
        <td data-l="Özellik" class="r num">${r.ozellik}</td><td data-l="Varyant" class="r num">${r.varyant || '—'}</td>
        <td data-l="Durum" class="small">${r.onayli && html`<span class="pill" style="background:#e9f7ef;color:#1d6b3a">Doğrulandı</span>`}${r.duzeltilmis && html`<span class="pill" style="background:#eef3ff;color:#2a4fa8">Düzeltildi</span>`}
          ${r.eksik.length > 0 && html`<span class="pill" style="background:#fff4e0;color:#8a5a00">Eksik: ${r.eksik.map(k => OZAD[k]).join(', ')}</span>`}${r.celiski > 0 && html`<span class="pill" style="background:#fff0f0;color:#a11">Çelişki</span>`}
          ${r.uretici && html`<span class="pill" style="background:#fff4e0;color:#8a5a00">Üretici onayı bekliyor</span>`}${r.degisti && html`<span class="pill">Değişti</span>`}</td></tr>`)}</tbody></table></div>` : html`<${Bos} title="Ürün bulunamadı" />`}</div>`}
  </${Sayfa}>`;
}

// Serbest metinle eşleştirme denemesi
function Deneme() {
  const [f, set] = useState({ ad: '', teknik: '', model: '' });
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const calistir = async e => { e?.preventDefault(); setBusy(true); try { setR(await api('kb.test', { body: f })); } catch (x) { hataGoster(x); } finally { setBusy(false); } };
  return html`<details class="card dig" style="padding:12px 16px"><summary><b>Eşleştirme denemesi</b> — bir müşteri ifadesini yazın, motorun hangi ürünü neden önerdiğini görün</summary>
    <form class="frow" style="margin-top:10px" onSubmit=${calistir}>
      <div class="grid g3"><label class="f"><span>Ürün adı</span><input class="in" value=${f.ad} placeholder="ör. Mini şalter kilidi pimleri içe dönük" onInput=${e => set({ ...f, ad: e.target.value })} /></label>
        <label class="f"><span>Teknik açıklama</span><input class="in" value=${f.teknik} placeholder="ör. MCB, 7 mm kelepçe" onInput=${e => set({ ...f, teknik: e.target.value })} /></label>
        <label class="f"><span>Model / kod</span><input class="in" value=${f.model} placeholder="ör. LSP-DEH-Y6" onInput=${e => set({ ...f, model: e.target.value })} /></label></div>
      <div><button class="btn d" disabled=${busy}>${I.ara} Eşleştir</button></div>
    </form>
    ${r && html`<div class="mt small">
      <div><b>Ürün tipi:</b> ${r.aile_ad || 'anlaşılamadı'} · <b>Talepten okunan:</b> ${Object.entries(r.talep_ozellik).map(([k, v]) => html`<span class="oz">${OZAD[k]}: <b>${ozDeger(k, v)}</b></span> `)}</div>
      ${r.uyarilar.map(u => html`<div class="warn">${I.uyari}<span>${u}</span></div>`)}
      <table class="oztab"><thead><tr><th>Aday</th><th>Durum</th><th>Doğrulanan</th><th>Farklı / teyit</th></tr></thead><tbody>
        ${r.adaylar.map(a => html`<tr><td><span class="code">${a.kod}</span> ${a.ad}</td><td>${{ tam: 'Tam uyumlu', muadil: 'Muadil', eksik: 'Teyit gerekir' }[a.durum]}</td>
          <td>${a.eslesen.map(x => x.ad).join(', ') || '—'}</td><td>${[...a.farkli.map(x => `✕ ${x.ad}`), ...a.eksik.map(x => `? ${x.ad}`)].join(', ') || '—'}</td></tr>`)}
        ${!r.adaylar.length && html`<tr><td colspan="4">Uygun aday yok.</td></tr>`}</tbody></table>
      ${r.elenen_sayisi > 0 && html`<div class="muted" style="margin-top:6px">${r.elenen_sayisi} aday teknik uyuşmazlık nedeniyle elendi${r.elenen[0] ? ` (ör. ${r.elenen[0].kod}: ${r.elenen[0].neden})` : ''}.</div>`}
    </div>`}
  </details>`;
}

// ---- Ürün ayrıntısı ve düzeltme
function DegerGirdi({ k, v, onChange }) {
  const t = OZELLIKLER[k];
  const d = v?.deger;
  if (t.tur === 'enum') return html`<div class="row wrap" style="gap:4px 10px">${t.liste.map(([val, ad]) => html`<label class="chk small"><input type="checkbox" checked=${(d || []).includes(val)}
    onChange=${e => { const s = new Set(d || []); e.target.checked ? s.add(val) : s.delete(val); onChange(s.size ? { deger: [...s] } : undefined); }} /> ${ad}</label>`)}</div>`;
  if (t.tur === 'bool') return html`<select class="in" value=${d === true ? '1' : d === false ? '0' : ''} onChange=${e => onChange(e.target.value === '' ? undefined : { deger: e.target.value === '1' })}><option value="">—</option><option value="1">Evet</option><option value="0">Hayır</option></select>`;
  if (t.tur === 'boyut') return html`<div class="row" style="gap:4px">${[0, 1, 2].map(i => html`<input class="in num" style="width:70px" value=${d?.[i] ?? ''} placeholder=${['A', 'B', 'C'][i]}
    onInput=${e => { const a = [...(d || [])]; a[i] = e.target.value.replace(',', '.'); onChange({ deger: a.filter(x => x !== '' && x !== undefined).map(Number) }); }} />`)}<span class="small muted">mm</span></div>`;
  return html`<div class="row" style="gap:4px;align-items:center"><input class="in num" style="width:80px" placeholder="en az" value=${d?.min ?? ''} onInput=${e => onChange({ deger: { ...(d || {}), min: e.target.value === '' ? null : Number(e.target.value.replace(',', '.')) } })} />
    <span>–</span><input class="in num" style="width:80px" placeholder="en çok" value=${d?.max ?? ''} onInput=${e => onChange({ deger: { ...(d || {}), max: Number(e.target.value.replace(',', '.')) } })} /><span class="small muted">${t.birim}</span></div>`;
}

export function UrunBilgiSayfasi({ kod, user }) {
  const { data, error, reload } = useApi('kb.item', { kod });
  const yon = user.role === 'yonetici';
  const [duz, setDuz] = useState(null);
  const [ek, setEk] = useState('');
  useEffect(() => {
    if (!data) return;
    const o = data.duzeltme;
    setDuz({ ozellik: o?.ozellik || {}, varyant: o?.varyant || {}, onayli: !!o?.onayli, note: o?.note || '',
      harici: (o?.harici_kodlar || []).join(', '), tr: (o?.es_anlamli?.tr || []).join(', '), en: (o?.es_anlamli?.en || []).join(', '), duzenle: {} });
  }, [data]);
  if (error) return html`<${Sayfa} title="Ürün bilgisi"><${Hata} e=${error} retry=${reload} /></${Sayfa}>`;
  if (!data || !duz) return html`<${Sayfa} title="Ürün bilgisi"><${Yukleniyor} /></${Sayfa}>`;
  const u = data.urun;
  const keys = [...new Set([...Object.keys(data.otomatik), ...Object.keys(duz.ozellik)])].filter(k => OZELLIKLER[k]);
  const deger = k => duz.ozellik[k] === null ? null : duz.ozellik[k] || data.otomatik[k];
  const setOz = (k, v) => setDuz(d => ({ ...d, ozellik: { ...d.ozellik, [k]: v } }));
  const kaydet = async () => {
    try {
      const liste = s => s.split(',').map(x => x.trim()).filter(Boolean);
      const temiz = Object.fromEntries(Object.entries(duz.ozellik).filter(([, v]) => v !== undefined));
      await api('kb.save', { body: { kod, ozellik: temiz, varyant: duz.varyant, onayli: duz.onayli, note: duz.note, harici_kodlar: liste(duz.harici), es_anlamli: { tr: liste(duz.tr), en: liste(duz.en) } } });
      toast('Ürün bilgisi kaydedildi; eşleştirme hemen bu bilgiyi kullanır', 'ok'); reload();
    } catch (e) { hataGoster(e); }
  };
  const sifirla = async () => { if (await onayla({ title: 'Düzeltmeleri kaldır', text: 'Bu ürün için yapılan tüm düzeltmeler silinip otomatik çıkarıma dönülecek.', ok: 'Kaldır', danger: true })) { try { await api('kb.reset', { body: { kod } }); toast('Düzeltmeler kaldırıldı', 'ok'); reload(); } catch (e) { hataGoster(e); } } };
  const eklenebilir = Object.keys(OZELLIKLER).filter(k => !keys.includes(k));
  return html`<${Sayfa} title=${u.kod} crumb=${html`<a href="#/urun-bilgi">Ürün bilgi tabanı</a> · ${AILE_AD[u.aile] || u.aile}`}
    actions=${yon && html`${data.duzeltme && html`<button class="btn g" onClick=${sifirla}>Düzeltmeleri kaldır</button>`}<button class="btn p" onClick=${kaydet}>${I.kaydet} Kaydet</button>`}>
    <div class="card"><div class="bd kbd">
      <img class="b" src=${u.gorsel} alt="" />
      <div class="frow">
        <div><h2 style="margin:0">${u.ad}</h2><div class="small muted">${u.kategori} · ${u.urun_tipi} · alt tip: ${u.alt_kategori} · <a href=${u.kaynak} target="_blank" rel="noopener">kaynak sayfa</a></div></div>
        ${u.kullanim && html`<div class="small"><b>Kullanım:</b> ${u.kullanim}</div>`}
        <div class="small">${u.aciklama}</div>
        <div class="row wrap" style="gap:6px">${u.eksik.map(k => html`<span class="pill" style="background:#fff4e0;color:#8a5a00">Kaynakta yok: ${OZAD[k]}</span>`)}
          ${u.celiski.map(c => html`<span class="pill" style="background:#fff0f0;color:#a11">${c.aciklama}</span>`)}
          ${u.ayirt_edici?.length > 0 && html`<span class="pill">Ayırt edici: ${u.ayirt_edici.map(k => OZAD[k]).join(', ')}</span>`}</div>
        ${yon && html`<label class="chk"><input type="checkbox" checked=${duz.onayli} onChange=${e => setDuz({ ...duz, onayli: e.target.checked })} /> Bu ürünün teknik bilgilerini kontrol ettim, doğru</label>`}
      </div></div></div>

    <div class="card"><div class="hd"><h2>Teknik özellikler (eşleştirmede kullanılan)</h2></div>
      <div class="tbl-wrap"><table class="kbo"><thead><tr><th>Özellik</th><th>Değer</th><th>Kaynak</th>${yon && html`<th></th>`}</tr></thead><tbody>
        ${keys.map(k => {
          const v = deger(k); const ov = duz.ozellik[k] !== undefined;
          const ac = duz.duzenle[k];
          return html`<tr class=${ov ? 'duz' : ''}><td>${OZAD[k]}</td>
            <td>${ac ? html`<${DegerGirdi} k=${k} v=${v} onChange=${x => setOz(k, x)} />` : v === null ? html`<i class="muted">Bilinmiyor (elle işaretlendi)</i>` : ozDeger(k, v)}</td>
            <td class="kay">${ov ? (duz.ozellik[k] === null ? 'Yönetici: bilinmiyor' : 'Yönetici düzeltmesi') : html`${v?.uretici && html`<span class="pill" style="background:#fff4e0;color:#8a5a00">Üretici kataloğu · onay bekliyor</span>`}${(v?.kaynak || []).map(s => html`<div title=${s.ham}>${s.url ? html`<a href=${s.url} target="_blank" rel="noopener">${s.alan}</a>` : s.alan}${s.ham ? `: "${s.ham.slice(0, 70)}${s.ham.length > 70 ? '…' : ''}"` : ''}</div>`)}`}</td>
            ${yon && html`<td class="r" style="white-space:nowrap"><button class="btn s" onClick=${() => setDuz(d => ({ ...d, duzenle: { ...d.duzenle, [k]: !ac } }))}>${ac ? 'Bitti' : 'Düzelt'}</button>
              ${!ov && v?.uretici && html`<button class="btn s" title="Üretici kataloğundaki değeri doğrulanmış bilgi olarak kaydet" onClick=${() => setOz(k, { deger: v.deger, not: 'Üretici kataloğundan onaylandı' })}>Onayla</button>`}
              ${!ov && html`<button class="btn s g" title="Kaynakta yanlış çıkarılmış; eşleştirmede kullanma" onClick=${() => setOz(k, null)}>Bilinmiyor</button>`}
              ${ov && html`<button class="btn s g" onClick=${() => setDuz(d => { const o = { ...d.ozellik }; delete o[k]; return { ...d, ozellik: o }; })}>Geri al</button>`}</td>`}</tr>`;
        })}
        ${!keys.length && html`<tr><td colspan="4" class="muted">Kaynak sayfada yapılandırılabilir teknik bilgi bulunamadı.</td></tr>`}
      </tbody></table></div>
      ${yon && eklenebilir.length > 0 && html`<div class="bd row wrap" style="gap:8px"><select class="in" style="width:auto" value=${ek} onChange=${e => setEk(e.target.value)}>
        <option value="">Özellik ekle…</option>${eklenebilir.map(k => html`<option value=${k}>${OZAD[k]}</option>`)}</select>
        <button class="btn s" disabled=${!ek} onClick=${() => { setDuz(d => ({ ...d, duzenle: { ...d.duzenle, [ek]: true }, ozellik: { ...d.ozellik, [ek]: undefined } })); setEk(''); }}>Ekle</button>
        <span class="small muted">Yalnızca kaynakla doğruladığınız bilgileri girin. Kaydettiğiniz değerler katalog senkronunda korunur.</span></div>`}
    </div>

    ${u.uretici && html`<div class="card" data-uretici><div class="hd"><h2>Üretici kataloğu karşılaştırması</h2></div><div class="bd small" style="display:grid;gap:8px">
      ${u.uretici.kaynaklar.length ? html`<div>Kaynak: ${u.uretici.kaynaklar.map(k => html`<a href=${k.url} target="_blank" rel="noopener" style="margin-right:10px">${k.xh} — ${k.baslik}</a>`)}</div>` : html`<div class="muted">Üretici sayfası bulunamadı ya da ürün tipi uyuşmadığı için kullanılmadı.</div>`}
      ${u.uretici.supheli?.length > 0 && html`<div style="color:var(--warn)">Kod eşleşiyor ama ürün tipi farklı görünen üretici sayfası kullanılmadı: ${u.uretici.supheli.map(x => x.baslik).join(', ')}</div>`}
      <div>Uyuşan: ${u.uretici.uyusan.length ? u.uretici.uyusan.map(k => OZAD[k.split('.').pop()] || k).join(', ') : '—'} · Üreticiden eklenen (onay bekliyor): ${u.uretici.eklenen.length ? u.uretici.eklenen.map(k => (k.includes('.') ? k.split('.')[0] + ' ' : '') + (OZAD[k.split('.').pop()] || k)).join(', ') : '—'}</div>
      ${u.uretici.fark.length > 0 && html`<div><b>Ürün sayfası ile üretici kataloğu farklı — manuel inceleme:</b><ul style="margin:4px 0 0;padding-left:18px">${u.uretici.fark.map(f => html`<li>${OZAD[f.ozellik]}${f.varyant ? ` (${f.varyant})` : ''}: ürün sayfası <b>${f.site}</b>, üretici <b>${f.uretici}</b> <span class="muted">"${(f.ham || '').slice(0, 90)}"</span></li>`)}</ul><span class="muted">Hiçbir değer otomatik değiştirilmedi; ürün sayfasındaki değer kullanılıyor.</span></div>`}
      ${u.uretici.oneriler?.length > 0 && html`<div><b>Düzeltme önerisi (onayınızı bekliyor):</b><ul style="margin:4px 0 0;padding-left:18px">${u.uretici.oneriler.map(o => html`<li>${OZAD[o.ozellik]}: ${o.gerekce} ${yon && html`<button class="btn s" onClick=${() => setOz(o.ozellik, { deger: o.deger, not: 'Üretici kataloğu ile düzeltildi: ' + o.ham })}>Öneriyi uygula</button>`}</li>`)}</ul></div>`}
    </div></div>`}

    ${u.varyantlar.length > 0 && html`<div class="card"><div class="hd"><h2>Varyantlar</h2></div><div class="bd"><table class="kbo"><thead><tr><th>Kod</th><th>Varyanta özel bilgi</th><th>Kaynaktaki not</th></tr></thead><tbody>
      ${u.varyantlar.map(v => html`<tr><td><span class="code">${v.kod}</span></td><td>${Object.entries(v.ozellik).map(([k, x]) => html`<span class="pill">${OZAD[k]}: ${ozDeger(k, x)}</span>`)}${!Object.keys(v.ozellik).length && html`<span class="muted small">—</span>`}</td>
        <td class="small">${v.not || html`<span style="color:var(--warn)">Varyant farkı kaynakta açıklanmamış</span>`}</td></tr>`)}</tbody></table></div></div>`}

    <div class="grid g2">
      <div class="card"><div class="hd"><h2>Eş anlamlı ifadeler ve harici kodlar</h2></div><div class="bd frow">
        <div class="small"><b>Otomatik (TR):</b> ${u.es_anlamli.tr.map(x => html`<span class="pill">${x}</span>`)}</div>
        <div class="small"><b>Otomatik (EN):</b> ${u.es_anlamli.en.map(x => html`<span class="pill">${x}</span>`)}</div>
        ${yon ? html`<label class="f"><span>Ek Türkçe ifadeler (virgülle)</span><input class="in" value=${duz.tr} onInput=${e => setDuz({ ...duz, tr: e.target.value })} /></label>
          <label class="f"><span>Ek İngilizce ifadeler (virgülle)</span><input class="in" value=${duz.en} onInput=${e => setDuz({ ...duz, en: e.target.value })} /></label>
          <label class="f"><span>Bu ürüne karşılık gelen harici model kodları (virgülle)</span><input class="in" value=${duz.harici} placeholder="ör. LSP-DEH-Y6" onInput=${e => setDuz({ ...duz, harici: e.target.value })} />
            <span class="fhint">Talepte bu kod geçerse ürün doğrudan aday olur (yine de onayınızı bekler).</span></label>
          <label class="f"><span>Not</span><textarea class="in" value=${duz.note} onInput=${e => setDuz({ ...duz, note: e.target.value })}></textarea></label>`
        : html`<div class="small">Harici kodlar: ${(data.duzeltme?.harici_kodlar || []).join(', ') || '—'}</div>`}
      </div></div>
      <div class="card"><div class="hd"><h2>Kaynak sayfadaki teknik tablo</h2></div><div class="bd"><table class="kbo"><tbody>
        ${u.teknik_tablo.map(s => html`<tr><td class="muted" style="width:40%">${s.k}</td><td>${s.v}</td></tr>`)}</tbody></table></div></div>
    </div>

    <div class="card"><div class="hd"><h2>Değişiklik geçmişi</h2></div><div class="bd">${data.degisiklik.length ? html`<ul class="tl">${data.degisiklik.map(c => html`<li>
      <b>${{ yeni: 'Katalogda yeni ürün', degisti: 'Ürün sayfası değişti', kaldirildi: 'Katalogdan kaldırıldı', duzeltme: 'Yönetici düzeltmesi' }[c.tur]}</b>
      ${c.tur === 'degisti' && c.detay && html`<div class="small">${Object.keys(c.detay).filter(k => k !== 'duzeltme_kontrol').map(k => k === 'ozellik' ? `Özellikler: ${Object.keys(c.detay.ozellik).map(x => OZAD[x] || x).join(', ')}` : { ad: 'Ürün adı', teknik_tablo: 'Teknik tablo', gorsel: 'Görsel', varyantlar: 'Varyantlar', kategori: 'Kategori', urun_tipi: 'Ürün tipi' }[k] || k).join(' · ')}
        ${c.detay.ad && html`<div>"${c.detay.ad.eski}" → "${c.detay.ad.yeni}"</div>`}
        ${c.detay.duzeltme_kontrol && html`<div style="color:var(--warn)">Düzelttiğiniz özellik(ler)in kaynağı değişti: ${c.detay.duzeltme_kontrol.map(x => OZAD[x]).join(', ')}. Düzeltmeniz korunuyor; kontrol edin.</div>`}</div>`}
      ${c.tur === 'duzeltme' && c.detay?.not && html`<div class="small">${c.detay.not}</div>`}
      <small>${zamanYaz(c.at)}${c.user_name ? ' · ' + c.user_name : ' · Katalog senkronu'}</small></li>`)}</ul>` : html`<span class="muted small">Kayıt yok. İlk senkronla birlikte ürün sayfası değişiklikleri burada görünür.</span>`}</div></div>
  </${Sayfa}>`;
}
