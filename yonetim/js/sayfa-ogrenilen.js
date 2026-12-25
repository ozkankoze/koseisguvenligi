// Öğrenilen eşleştirmeler: talep analizinde önerilen ürün yerine başka ürün seçildiğinde kaydedilir.
// Sonraki benzer taleplerde aday olarak öne çıkar; teknik uyuşmazlık varsa yine elenir.
import { html, useState, useMemo, api, useApi, Sayfa, Yukleniyor, Hata, Bos, I, toast, hataGoster, zamanYaz, onayla, debounce } from './ui.js';

export function Ogrenilenler({ user }) {
  const [q, setQ] = useState(''); const [qd, setQd] = useState('');
  const gecikmeli = useMemo(() => debounce(v => setQd(v), 250), []);
  const { data, error, reload } = useApi('learned.list', { q: qd });
  const [duz, setDuz] = useState(null);
  const yonetici = user?.role === 'yonetici';
  const kaydet = async (r, deg) => {
    try { await api('learned.save', { body: { id: r.id, ...deg } }); toast('Kaydedildi'); setDuz(null); reload(); } catch (e) { hataGoster(e); }
  };
  const sil = async r => {
    if (!await onayla({ title: 'Öğrenilen eşleştirme silinsin mi?', text: `"${r.phrase.slice(0, 120)}" → ${r.code}. Bu ifade sonraki taleplerde artık bu ürünü öne çıkarmaz.`, ok: 'Sil', danger: true })) return;
    try { await api('learned.delete', { body: { id: r.id } }); toast('Silindi'); reload(); } catch (e) { hataGoster(e); }
  };
  return html`<${Sayfa} title="Öğrenilen eşleştirmeler" crumb="Talep analizindeki düzeltmelerinizden · teknik kontrolün yerine geçmez">
    <div class="card mb"><div class="bd small muted" style="display:grid;gap:4px">
      <span>Talep analizinde sistemin önerdiği ürün yerine başka bir ürün seçtiğinizde, müşterinin orijinal ifadesi ve seçtiğiniz kod burada saklanır.</span>
      <span>Aynı ya da çok benzer ifade (veya aynı rakip model kodu) yeniden geldiğinde seçtiğiniz ürün aday listesinde öne çıkar. Kritik teknik özellik uyuşmuyorsa geçmiş seçime rağmen elenir ve uyarı gösterilir.</span>
    </div></div>
    <div class="bar"><div class="search">${I.ara}<input class="in" type="search" placeholder="İfade veya ürün kodu" aria-label="Ara" value=${q} onInput=${e => { setQ(e.target.value); gecikmeli(e.target.value); }} /></div></div>
    ${error ? html`<${Hata} e=${error} retry=${reload} />` : !data ? html`<${Yukleniyor} />` : html`<div class="card">${data.items.length ? html`<div class="tbl-wrap"><table class="tbl resp">
      <thead><tr><th>Müşteri ifadesi</th><th>Seçilen ürün</th><th>Sistemin önerisi</th><th class="r">Kullanım</th><th>Son kullanım</th><th>Durum</th><th></th></tr></thead>
      <tbody>${data.items.map(r => duz?.id === r.id ? html`<tr data-ogr=${r.id}>
          <td colspan="7"><div class="frow">
            <label class="f"><span>Müşteri ifadesi</span><textarea class="in" rows="2" value=${duz.phrase} onInput=${e => setDuz({ ...duz, phrase: e.target.value })}></textarea></label>
            <div class="row wrap" style="gap:8px">
              <label class="f" style="flex:0 0 180px"><span>Ürün kodu</span><input class="in" value=${duz.code} onInput=${e => setDuz({ ...duz, code: e.target.value })} /></label>
              <label class="f" style="flex:1"><span>Not</span><input class="in" value=${duz.note || ''} onInput=${e => setDuz({ ...duz, note: e.target.value })} /></label>
            </div>
            <div class="row" style="gap:8px"><button class="btn p" onClick=${() => kaydet(r, { phrase: duz.phrase, code: duz.code, note: duz.note || '' })}>${I.kaydet} Kaydet</button><button class="btn" onClick=${() => setDuz(null)}>Vazgeç</button></div>
          </div></td></tr>` : html`<tr data-ogr=${r.id} style=${r.active ? '' : 'opacity:.55'}>
        <td data-l="İfade" style="max-width:420px">${r.phrase}${r.note && html`<div class="small muted">${r.note}</div>`}${r.ext_codes?.length > 0 && html`<div class="small muted">Harici kod: ${r.ext_codes.join(', ')}</div>`}</td>
        <td data-l="Seçilen"><span class="code">${r.code}</span><div class="small muted">${r.ad || html`<span style="color:var(--warn)">Katalogda yok</span>`}</div></td>
        <td data-l="Öneri" class="small">${r.suggested || '—'}</td>
        <td data-l="Kullanım" class="r num">${r.uses}</td>
        <td data-l="Son kullanım" class="small">${r.last_used_at ? zamanYaz(r.last_used_at) : '—'}<div class="muted">${r.created_by_name || ''}</div></td>
        <td data-l="Durum">${r.active ? html`<span class="pill" style="background:#e9f7ef;color:#1d6b3a">Etkin</span>` : html`<span class="pill">Pasif</span>`}</td>
        <td class="r" style="white-space:nowrap">${yonetici && html`
          <button class="btn s g" title="Düzenle" onClick=${() => setDuz({ id: r.id, phrase: r.phrase, code: r.code, note: r.note })}>${I.kalem}</button>
          <button class="btn s g" onClick=${() => kaydet(r, { active: !r.active })}>${r.active ? 'Pasifleştir' : 'Etkinleştir'}</button>
          <button class="btn s g" title="Sil" aria-label="Sil" onClick=${() => sil(r)}>${I.cop}</button>`}</td></tr>`)}</tbody></table></div>`
      : html`<${Bos} title="Henüz öğrenilen eşleştirme yok">Talep analizinde önerilen yerine başka ürün seçtiğinizde burada görünür.</${Bos}>`}</div>`}
  </${Sayfa}>`;
}
