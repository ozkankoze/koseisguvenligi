import { h, render, Fragment } from '../vendor/preact.mjs';
import { useState, useEffect, useRef, useMemo, useCallback } from '../vendor/hooks.mjs';
import htm from '../vendor/htm.mjs';

export const html = htm.bind(h);
export { h, render, Fragment, useState, useEffect, useRef, useMemo, useCallback };

// ---------- API ----------
export class ApiError extends Error { constructor(status, msg, fields) { super(msg); this.status = status; this.fields = fields || {}; } }
let onUnauthorized = () => {};
export const setUnauthorizedHandler = fn => { onUnauthorized = fn; };

export async function api(route, { method, body, params } = {}) {
  const qs = new URLSearchParams({ r: route, ...(params || {}) });
  for (const [k, v] of [...qs]) if (v === '' || v === 'undefined' || v === 'null') qs.delete(k);
  const m = method || (body ? 'POST' : 'GET');
  const res = await fetch(`/api/admin?${qs}`, {
    method: m, credentials: 'same-origin',
    headers: m === 'GET' ? {} : { 'content-type': 'application/json', 'x-kose-yonetim': '1' },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* boş */ }
  if (!res.ok) {
    if (res.status === 401 && route !== 'auth.login') onUnauthorized();
    throw new ApiError(res.status, data?.error || `Sunucu hatası (${res.status})`, data?.fields);
  }
  return data;
}

// Veri yükleme kancası
export function useApi(route, params, deps = []) {
  const [st, set] = useState({ loading: true, data: null, error: null });
  const reload = useCallback(async () => {
    set(s => ({ ...s, loading: true }));
    try { set({ loading: false, data: await api(route, { params }), error: null }); }
    catch (e) { set({ loading: false, data: null, error: e }); }
  }, [route, JSON.stringify(params)]);
  useEffect(() => { reload(); }, [reload, ...deps]);
  return { ...st, reload, setData: d => set(s => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}

// ---------- yönlendirme (hash) ----------
export const go = path => { location.hash = '#' + path; };
export function useRoute() {
  const get = () => (location.hash.replace(/^#/, '') || '/pano');
  const [r, set] = useState(get());
  useEffect(() => { const f = () => set(get()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}

// ---------- bildirim ----------
let pushToast = () => {};
export function Toasts() {
  const [list, set] = useState([]);
  pushToast = (msg, kind) => {
    const id = Math.random();
    set(l => [...l, { id, msg, kind }]);
    setTimeout(() => set(l => l.filter(x => x.id !== id)), kind === 'err' ? 6000 : 3200);
  };
  return html`<div class="toasts" role="status" aria-live="polite">${list.map(t => html`<div class=${'toast ' + (t.kind || '')} key=${t.id}>${t.msg}</div>`)}</div>`;
}
export const toast = (m, k) => pushToast(m, k);
export const hataGoster = e => toast(e?.message || 'Bir hata oluştu', 'err');

// ---------- modal ----------
export function Modal({ title, onClose, children, footer, wide }) {
  const ref = useRef();
  useEffect(() => {
    const prev = document.activeElement;
    const k = e => { if (e.key === 'Escape') onClose?.(); };
    addEventListener('keydown', k);
    setTimeout(() => ref.current?.querySelector('input,select,textarea,button:not(.ic)')?.focus(), 30);
    return () => { removeEventListener('keydown', k); prev?.focus?.(); };
  }, []);
  return html`<div class="scrim" onMouseDown=${e => { if (e.target === e.currentTarget) onClose?.(); }}>
    <div class=${'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label=${title} ref=${ref}>
      <div class="mh"><h3>${title}</h3><span class="sp"></span><button class="ic" type="button" onClick=${onClose} aria-label="Kapat">${I.x}</button></div>
      <div class="mb">${children}</div>
      ${footer && html`<div class="mf">${footer}</div>`}
    </div></div>`;
}

export function confirmDialog(mount, { title, text, ok = 'Onayla', danger }) {
  return new Promise(res => {
    const close = v => { render(null, mount); res(v); };
    render(html`<${Modal} title=${title} onClose=${() => close(false)} footer=${html`
      <button class="btn" type="button" onClick=${() => close(false)}>Vazgeç</button>
      <button class=${'btn ' + (danger ? 'p' : 'd')} type="button" onClick=${() => close(true)}>${ok}</button>`}>
      <p style="margin:0;white-space:pre-line">${text}</p></${Modal}>`, mount);
  });
}
let dlgMount;
export const onayla = opts => { if (!dlgMount) { dlgMount = document.createElement('div'); document.body.append(dlgMount); } return confirmDialog(dlgMount, opts); };

// ---------- biçimlendirme ----------
export const tarihYaz = d => { if (!d) return '—'; const [y, m, g] = String(d).slice(0, 10).split('-'); return `${g}.${m}.${y}`; };
export const zamanYaz = t => t ? new Date(t).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' }) : '—';
export const bugunISO = (ek = 0) => {
  const d = new Date(Date.now() + ek * 864e5);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
};
export const gunEkle = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const norm = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export async function panoyaKopyala(text) {
  try { await navigator.clipboard.writeText(text); toast('Panoya kopyalandı', 'ok'); }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('Panoya kopyalandı', 'ok'); }
}
export function dosyaIndir(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}

// ---------- küçük bileşenler ----------
export const Durum = ({ s, ad }) => html`<span class=${'badge b-' + s}><i></i>${ad}</span>`;
export function Alan({ label, req, err, hint, children, class: cls }) {
  return html`<label class=${'f ' + (cls || '')}><span>${label}${req && html` <em>*</em>`}</span>${children}${err && html`<span class="ferr">${err}</span>`}${hint && !err && html`<span class="fhint">${hint}</span>`}</label>`;
}
export const Bos = ({ title, children }) => html`<div class="empty"><b>${title}</b>${children}</div>`;
export const Yukleniyor = () => html`<div class="card"><div class="bd grid"><div class="skel" style="height:22px;width:40%"></div><div class="skel" style="height:14px"></div><div class="skel" style="height:14px;width:80%"></div></div></div>`;
export const Hata = ({ e, retry }) => html`<div class="card"><div class="empty"><b>Yüklenemedi</b>${e?.message}<div class="mt"><button class="btn" onClick=${retry}>Tekrar dene</button></div></div></div>`;

// ---------- ikonlar (çizgi ikon seti) ----------
const ic = d => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const I = {
  pano: ic(html`<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>`),
  teklif: ic(html`<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>`),
  musteri: ic(html`<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>`),
  talep: ic(html`<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5M12 3v12"/>`),
  gecmis: ic(html`<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>`),
  ayar: ic(html`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>`),
  arti: ic(html`<path d="M12 5v14M5 12h14"/>`),
  x: ic(html`<path d="M18 6 6 18M6 6l12 12"/>`),
  ara: ic(html`<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>`),
  grip: ic(html`<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>`),
  cop: ic(html`<path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>`),
  pdf: ic(html`<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 18v-6M9 15l3 3 3-3"/>`),
  goz: ic(html`<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>`),
  wa: ic(html`<path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 21l2.1-5.4A8.4 8.4 0 1 1 21 11.5z"/>`),
  mail: ic(html`<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>`),
  kopya: ic(html`<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>`),
  revize: ic(html`<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>`),
  kaydet: ic(html`<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>`),
  zil: ic(html`<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>`),
  uyari: ic(html`<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>`),
  tamam: ic(html`<path d="M20 6 9 17l-5-5"/>`),
  menu: ic(html`<path d="M3 6h18M3 12h18M3 18h18"/>`),
  tel: ic(html`<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>`),
  indir: ic(html`<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>`),
  geri: ic(html`<path d="M19 12H5M12 19l-7-7 7-7"/>`),
  cikis: ic(html`<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>`),
};

export function Sayfa({ title, crumb, actions, children }) {
  useEffect(() => { document.title = `${title} · Köse Yönetim`; }, [title]);
  return html`<header class="top"><div style="min-width:0">${crumb && html`<div class="crumb">${crumb}</div>`}<h1>${title}</h1></div><span class="sp"></span><div class="btns">${actions}</div></header>
    <div class="page">${children}</div>`;
}
export const hashQuery = () => new URLSearchParams(location.hash.split('?')[1] || '');
