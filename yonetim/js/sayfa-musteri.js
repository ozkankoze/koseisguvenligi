import {
  html, useState, useEffect, useMemo, api, useApi, Sayfa, Yukleniyor, Hata, Durum, Modal, Alan, Bos, I, go, toast, hataGoster,
  tarihYaz, zamanYaz, debounce, onayla, TarihGirdi,
} from './ui.js';
import { paraYaz, DURUM_AD } from './hesap.js';
import { HITAP_SECENEK, hitapBelirle } from './ortak/hitap.js';

const ALANLAR = [
  ['company', 'Firma unvanı', true], ['contact', 'Yetkili kişi'], ['phone', 'Telefon'], ['whatsapp', 'WhatsApp'], ['email', 'E-posta'],
  ['tax_no', 'Vergi numarası'], ['tax_office', 'Vergi dairesi'], ['sector', 'Sektör'],
];
export const ILETISIM_AD = { telefon: 'Telefon', whatsapp: 'WhatsApp', eposta: 'E-posta', toplanti: 'Toplantı', ziyaret: 'Ziyaret', not: 'Not' };

export function MusteriFormu({ ilk, onSaved, onClose }) {
  const [f, set] = useState({ ...Object.fromEntries(ALANLAR.map(a => [a[0], ''])), address: '', notes: '', follow_up_date: '', follow_up_note: '', ...(ilk || {}), salutation: ilk?.salutation || 'otomatik' });
  const [err, setErr] = useState({});
  const [busy, setBusy] = useState(false);
  const kaydet = async () => {
    setBusy(true);
    try {
      const body = Object.fromEntries(Object.entries(f).filter(([k]) => [...ALANLAR.map(a => a[0]), 'address', 'notes', 'follow_up_date', 'follow_up_note', 'salutation', 'id'].includes(k)));
      const r = await api('customer.save', { body }); toast(ilk?.id ? 'Müşteri güncellendi' : 'Müşteri eklendi', 'ok'); onSaved(r);
    } catch (e) { setErr(e.fields || {}); hataGoster(e); } finally { setBusy(false); }
  };
  const inp = (k, type = 'text', extra = {}) => html`<input class="in" type=${type} value=${f[k] || ''} aria-invalid=${err[k] ? 'true' : null} onInput=${e => set({ ...f, [k]: e.target.value })} ...${extra} />`;
  return html`<${Modal} title=${ilk?.id ? 'Müşteriyi düzenle' : 'Yeni müşteri'} onClose=${onClose} footer=${html`<button class="btn" onClick=${onClose}>Vazgeç</button><button class="btn p" disabled=${busy} onClick=${kaydet}>Kaydet</button>`}>
    <div class="frow">
      <${Alan} label="Firma unvanı" req err=${err.company}>${inp('company')}</${Alan}>
      <div class="grid g2">
        <${Alan} label="Yetkili kişi" err=${err.contact}>${inp('contact')}</${Alan}>
        <${Alan} label="Hitap" err=${err.salutation} hint=${html`Mesajlarda: <b data-hitap-onizleme>${hitapBelirle(f.contact, f.salutation).metin}</b>${hitapBelirle(f.contact, f.salutation).kaynak === 'belirsiz' ? ' — addan belirlenemedi, tahmin yapılmadı' : ''}`}>
          <select class="in" aria-label="Hitap" value=${f.salutation || 'otomatik'} onChange=${e => set({ ...f, salutation: e.target.value })}>${HITAP_SECENEK.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></${Alan}>
        <${Alan} label="Sektör" err=${err.sector}>${inp('sector', 'text', { list: 'sektorler' })}</${Alan}>
        <${Alan} label="Telefon" err=${err.phone}>${inp('phone', 'tel')}</${Alan}>
        <${Alan} label="WhatsApp" err=${err.whatsapp} hint="Ülke koduyla: 90 5xx…">${inp('whatsapp', 'tel')}</${Alan}>
        <${Alan} label="E-posta" err=${err.email}>${inp('email', 'email')}</${Alan}>
        <${Alan} label="Vergi numarası" err=${err.tax_no}>${inp('tax_no', 'text', { inputmode: 'numeric' })}</${Alan}>
        <${Alan} label="Vergi dairesi" err=${err.tax_office}>${inp('tax_office')}</${Alan}>
        <${Alan} label="Takip tarihi" err=${err.follow_up_date}><${TarihGirdi} label="Takip tarihi" value=${f.follow_up_date || ''} onChange=${v => set({ ...f, follow_up_date: v })} /></${Alan}>
      </div>
      <${Alan} label="Firma adresi" err=${err.address}><textarea class="in" style="min-height:60px" value=${f.address || ''} onInput=${e => set({ ...f, address: e.target.value })}></textarea></${Alan}>
      <${Alan} label="Müşteri notları" err=${err.notes}><textarea class="in" value=${f.notes || ''} onInput=${e => set({ ...f, notes: e.target.value })}></textarea></${Alan}>
      <datalist id="sektorler">${['Gıda', 'Otomotiv', 'Makina', 'Kimya', 'Enerji', 'İnşaat', 'Tekstil', 'Lojistik', 'OSGB', 'Metal', 'Plastik', 'İlaç'].map(s => html`<option value=${s} />`)}</datalist>
    </div></${Modal}>`;
}

// Teklif ekranındaki müşteri seçici (arama + yeni müşteri)
export function MusteriSec({ value, onChange, err }) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState([]);
  const [open, setOpen] = useState(false);
  const [yeni, setYeni] = useState(false);
  const ara = useMemo(() => debounce(async v => { try { setRes((await api('customers', { params: { q: v } })).rows.slice(0, 8)); } catch (e) { hataGoster(e); } }, 200), []);
  useEffect(() => { if (open) ara(q); }, [q, open]);
  if (value) return html`<div><span class="lbl">Müşteri</span><div class="row" style="margin-top:5px;border:1px solid var(--line);border-radius:10px;padding:10px 12px">
    <div style="flex:1;min-width:0"><b>${value.company}</b><div class="small muted">${[value.contact, value.phone, value.email].filter(Boolean).join(' · ') || 'İletişim bilgisi yok'}</div></div>
    <button class="btn s" type="button" onClick=${() => onChange(null)}>Değiştir</button></div></div>`;
  return html`<div class="f"><span>Müşteri <em>*</em></span><div class="row">
    <div class="combo" style="flex:1">
      <input class="in" placeholder="Firma, yetkili veya vergi no ile ara" aria-label="Müşteri ara" aria-invalid=${err ? 'true' : null} value=${q}
        onInput=${e => { setQ(e.target.value); setOpen(true); }} onFocus=${() => setOpen(true)} onBlur=${e => { const el = e.target; setTimeout(() => { if (document.activeElement !== el) setOpen(false); }, 150); }} />
      ${open && html`<div class="list">${res.length ? res.map(c => html`<div class="opt" onMouseDown=${ev => { ev.preventDefault(); onChange(c); setOpen(false); }}>
        <div><b>${c.company}</b><small>${[c.contact, c.sector, c.phone].filter(Boolean).join(' · ')}</small></div></div>`)
        : html`<div class="opt muted">${q ? 'Eşleşen müşteri yok' : 'Müşteri kaydı yok'}</div>`}</div>`}
    </div>
    <button class="btn" type="button" onClick=${() => setYeni(true)}>${I.arti} Yeni müşteri</button></div>
    ${err && html`<span class="ferr">${err}</span>`}
    ${yeni && html`<${MusteriFormu} ilk=${{ company: q }} onClose=${() => setYeni(false)} onSaved=${c => { setYeni(false); onChange(c); }} />`}
  </div>`;
}

export function Musteriler() {
  const [f, setF] = useState({ q: '', sector: '', f: '' });
  const [qd, setQd] = useState('');
  const setQ = useMemo(() => debounce(v => setQd(v), 250), []);
  const { data, error, reload, loading } = useApi('customers', { q: qd, sector: f.sector, f: f.f });
  const [yeni, setYeni] = useState(false);
  return html`<${Sayfa} title="Müşteriler" actions=${html`<button class="btn p" onClick=${() => setYeni(true)}>${I.arti} Yeni müşteri</button>`}>
    <div class="bar">
      <div class="search">${I.ara}<input class="in" type="search" placeholder="Firma, yetkili, e-posta, telefon, vergi no" aria-label="Müşteri ara" value=${f.q} onInput=${e => { setF({ ...f, q: e.target.value }); setQ(e.target.value); }} /></div>
      <select class="in" style="width:auto" aria-label="Sektör" value=${f.sector} onChange=${e => setF({ ...f, sector: e.target.value })}>
        <option value="">Tüm sektörler</option>${(data?.sectors || []).map(s => html`<option value=${s}>${s}</option>`)}</select>
    </div>
    <div class="chips mb">${[['', 'Tümü'], ['acik', 'Açık teklifi olanlar'], ['takip', 'Takipte'], ['teklifsiz', 'Teklif verilmemiş']].map(([k, l]) => html`<button type="button" class=${'chip' + (f.f === k ? ' on' : '')} onClick=${() => setF({ ...f, f: k })}>${l}</button>`)}</div>
    ${error ? html`<${Hata} e=${error} retry=${reload} />` : !data ? html`<${Yukleniyor} />` : html`<div class="card">${data.rows.length ? html`<div class="tbl-wrap"><table class="tbl resp">
      <thead><tr><th>Firma</th><th>Yetkili</th><th>İletişim</th><th>Sektör</th><th class="r">Teklif</th><th>Son teklif</th><th>Takip</th></tr></thead>
      <tbody>${data.rows.map(c => html`<tr class="click" onClick=${() => go('/musteri/' + c.id)}>
        <td data-l="Firma"><a href=${'#/musteri/' + c.id} onClick=${e => e.stopPropagation()}><b>${c.company}</b></a></td>
        <td data-l="Yetkili">${c.contact || '—'}</td>
        <td data-l="İletişim" class="small">${c.phone || c.email || '—'}</td>
        <td data-l="Sektör">${c.sector || '—'}</td>
        <td class="r num" data-l="Teklif">${c.teklif_sayisi}${c.acik_teklif ? html` <span class="badge b-iletildi">${c.acik_teklif} açık</span>` : ''}</td>
        <td data-l="Son teklif">${tarihYaz(c.son_teklif)}</td>
        <td data-l="Takip">${c.follow_up_date ? tarihYaz(c.follow_up_date) : '—'}</td></tr>`)}</tbody></table></div>`
      : html`<${Bos} title=${loading ? 'Yükleniyor…' : 'Müşteri bulunamadı'}>${!loading && html`<div class="mt"><button class="btn p" onClick=${() => setYeni(true)}>${I.arti} Yeni müşteri</button></div>`}</${Bos}>`}</div>`}
    ${yeni && html`<${MusteriFormu} onClose=${() => setYeni(false)} onSaved=${c => { setYeni(false); go('/musteri/' + c.id); }} />`}
  </${Sayfa}>`;
}

export function MusteriSayfasi({ id }) {
  const { data: c, error, reload } = useApi('customer', { id });
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState('teklif');
  const [not, setNot] = useState({ kind: 'telefon', note: '' });
  if (error) return html`<${Sayfa} title="Müşteri"><${Hata} e=${error} retry=${reload} /></${Sayfa}>`;
  if (!c) return html`<${Sayfa} title="Müşteri"><${Yukleniyor} /></${Sayfa}>`;
  const ekle = async () => {
    try { await api('contact.add', { body: { customer_id: c.id, ...not } }); setNot({ ...not, note: '' }); toast('Kaydedildi', 'ok'); reload(); }
    catch (e) { hataGoster(e); }
  };
  const sil = async () => {
    if (!await onayla({ title: 'Müşteriyi sil', text: `${c.company} kaydı silinecek.`, ok: 'Sil', danger: true })) return;
    try { await api('customer.delete', { body: { id: c.id } }); toast('Silindi', 'ok'); go('/musteriler'); } catch (e) { hataGoster(e); }
  };
  const wa = String(c.whatsapp || '').replace(/\D/g, '').replace(/^0/, '90');
  const tel = c.phone ? c.phone.replace(/[^\d+]/g, '') : null;
  const latest = c.quotes.filter(q => !q.superseded_by);
  return html`<${Sayfa} title=${c.company} crumb=${html`<a href="#/musteriler">Müşteriler</a>`}
    actions=${html`<button class="btn" onClick=${() => setEdit(true)}>${I.revize} Düzenle</button><a class="btn p" href=${'#/teklif/yeni?musteri=' + c.id}>${I.arti} Yeni teklif</a>`}>
    <div class="split">
      <div>
        <div class="card"><div class="hd">
          ${[['teklif', `Teklifler (${latest.length})`], ['talep', `Talepler (${c.requests.length})`], ['iletisim', `İletişim geçmişi (${c.contacts.length})`]].map(([k, l]) => html`<button class=${'chip' + (tab === k ? ' on' : '')} onClick=${() => setTab(k)}>${l}</button>`)}
        </div>
        ${tab === 'teklif' && (c.quotes.length ? html`<div class="tbl-wrap"><table class="tbl resp"><thead><tr><th>Teklif no</th><th>Tarih</th><th>Durum</th><th class="r">Tutar (KDV hariç)</th></tr></thead>
          <tbody>${c.quotes.map(q => html`<tr class="click" onClick=${() => go('/teklif/' + q.id)} style=${q.superseded_by ? 'opacity:.6' : ''}>
            <td data-l="Teklif no"><span class="code">${q.revision ? `${q.number}-R${q.revision}` : q.number}</span>${q.superseded_by && html` <span class="small muted">(eski sürüm)</span>`}</td>
            <td data-l="Tarih">${tarihYaz(q.quote_date)}</td><td data-l="Durum"><${Durum} s=${q.status} ad=${DURUM_AD[q.status]} /></td>
            <td class="r num" data-l="Tutar">${paraYaz(q.totals?.matrah || 0, q.currency)}</td></tr>`)}</tbody></table></div>`
          : html`<${Bos} title="Henüz teklif yok"><div class="mt"><a class="btn p" href=${'#/teklif/yeni?musteri=' + c.id}>${I.arti} Yeni teklif</a></div></${Bos}>`)}
        ${tab === 'talep' && (c.requests.length ? html`<div class="tbl-wrap"><table class="tbl resp"><tbody>${c.requests.map(r => html`<tr class="click" onClick=${() => go('/talep/' + r.id)}>
          <td data-l="Talep"><b>${r.title || r.filename}</b></td><td data-l="Satır">${r.satir} satır</td><td data-l="Tarih">${zamanYaz(r.created_at)}</td>
          <td data-l="Durum">${r.status === 'teklife_donustu' ? html`<span class="badge b-onaylandi">Teklife dönüştü</span>` : html`<span class="badge">İnceleniyor</span>`}</td></tr>`)}</tbody></table></div>`
          : html`<${Bos} title="Talep yok"><div>Bu müşteriye ait PDF/Excel talep listesi yüklenmemiş.</div></${Bos}>`)}
        ${tab === 'iletisim' && html`<div class="bd">
          <div class="row wrap mb"><select class="in" style="width:auto" aria-label="İletişim türü" value=${not.kind} onChange=${e => setNot({ ...not, kind: e.target.value })}>${Object.entries(ILETISIM_AD).map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select>
            <input class="in" style="flex:1;min-width:200px" placeholder="Görüşme notu ekleyin" value=${not.note} onInput=${e => setNot({ ...not, note: e.target.value })} onKeyDown=${e => e.key === 'Enter' && not.note.trim() && ekle()} />
            <button class="btn d" disabled=${!not.note.trim()} onClick=${ekle}>Ekle</button></div>
          ${c.contacts.length ? html`<ul class="tl">${c.contacts.map(l => html`<li><b>${ILETISIM_AD[l.kind] || l.kind}</b> · ${l.note}<small>${zamanYaz(l.at)} · ${l.user_name || ''}</small></li>`)}</ul>` : html`<span class="muted small">Henüz iletişim kaydı yok.</span>`}
        </div>`}
        </div>
      </div>
      <div class="stick">
        <div class="card"><div class="hd"><h2>Firma bilgileri</h2></div><div class="bd">
          <dl class="dl">
            <dt>Yetkili</dt><dd>${c.contact || '—'}</dd>
            <dt>Hitap</dt><dd>${hitapBelirle(c.contact, c.salutation).metin} <span class="muted small">(${(HITAP_SECENEK.find(h => h[0] === (c.salutation || 'otomatik')) || HITAP_SECENEK[0])[1]})</span></dd>
            <dt>Telefon</dt><dd>${tel ? html`<a href=${'tel:' + tel}>${c.phone}</a>` : '—'}</dd>
            <dt>WhatsApp</dt><dd>${wa ? html`<a href=${'https://wa.me/' + wa} target="_blank" rel="noopener noreferrer">${c.whatsapp}</a>` : '—'}</dd>
            <dt>E-posta</dt><dd>${c.email ? html`<a href=${'mailto:' + c.email}>${c.email}</a>` : '—'}</dd>
            <dt>Vergi no</dt><dd>${c.tax_no || '—'}</dd><dt>Vergi dairesi</dt><dd>${c.tax_office || '—'}</dd>
            <dt>Sektör</dt><dd>${c.sector || '—'}</dd><dt>Adres</dt><dd style="white-space:pre-line">${c.address || '—'}</dd>
            <dt>Takip</dt><dd>${c.follow_up_date ? `${tarihYaz(c.follow_up_date)}${c.follow_up_note ? ' · ' + c.follow_up_note : ''}` : '—'}</dd>
          </dl>
          ${c.notes && html`<div class="hr"></div><div class="small" style="white-space:pre-line">${c.notes}</div>`}
          <div class="hr"></div><div class="small muted">Kayıt: ${zamanYaz(c.created_at)}</div>
          ${!c.quotes.length && html`<button class="btn danger s mt" onClick=${sil}>${I.cop} Müşteriyi sil</button>`}
        </div></div>
      </div>
    </div>
    ${edit && html`<${MusteriFormu} ilk=${c} onClose=${() => setEdit(false)} onSaved=${() => { setEdit(false); reload(); }} />`}
  </${Sayfa}>`;
}
