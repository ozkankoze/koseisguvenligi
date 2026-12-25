import { html, render, useState, useEffect, api, useRoute, go, Toasts, I, setUnauthorizedHandler, hataGoster, toast } from './ui.js';
import { Pano } from './sayfa-pano.js';
import { Teklifler, TeklifSayfasi } from './sayfa-teklif.js';
import { Musteriler, MusteriSayfasi } from './sayfa-musteri.js';
import { Talepler, TalepSayfasi } from './sayfa-talep.js';
import { Ayarlar, Gecmis } from './sayfa-ayar.js';

function Giris({ onLogin }) {
  const [f, set] = useState({ email: '', password: '' });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr(null);
    try { const r = await api('auth.login', { body: f }); onLogin(r.user); }
    catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  };
  return html`<div class="login">
    <div class="art">
      <img src="/img/kose-is-guvenligi-beyaz.svg" alt="Köse İş Güvenliği" />
      <div><h2>Teklif ve müşteri yönetimi</h2><p>Talep listelerini analiz edin, katalogdan teklif hazırlayın, PDF'i tek tıkla alın ve süreci takip edin.</p></div>
      <small style="color:#7c808a">Yalnızca yetkili kullanıcılar içindir. Tüm girişler kayıt altına alınır.</small>
    </div>
    <div class="frm"><form onSubmit=${submit} novalidate>
      <h1>Yönetim paneli</h1>
      <p class="muted" style="margin:-6px 0 6px">Devam etmek için giriş yapın.</p>
      <label class="f"><span>E-posta</span><input class="in" type="email" autocomplete="username" required value=${f.email} onInput=${e => set({ ...f, email: e.target.value })} /></label>
      <label class="f"><span>Şifre</span><input class="in" type="password" autocomplete="current-password" required value=${f.password} onInput=${e => set({ ...f, password: e.target.value })} /></label>
      ${err && html`<div class="ferr" role="alert">${err}</div>`}
      <button class="btn p" type="submit" disabled=${busy}>${busy ? 'Giriş yapılıyor…' : 'Giriş yap'}</button>
    </form></div>
  </div>`;
}

const MENU = [
  ['/pano', 'Pano', I.pano],
  ['/teklifler', 'Teklifler', I.teklif],
  ['/musteriler', 'Müşteriler', I.musteri],
  ['/talepler', 'Talep analizi', I.talep],
  ['/gecmis', 'İşlem geçmişi', I.gecmis],
  ['/ayarlar', 'Ayarlar', I.ayar],
];

function Uygulama({ user, onLogout }) {
  const route = useRoute();
  const [navOpen, setNav] = useState(false);
  useEffect(() => { setNav(false); scrollTo(0, 0); }, [route]);
  const parts = route.split('?')[0].split('/').filter(Boolean);
  const [a, b] = parts;
  let page;
  if (a === 'pano') page = html`<${Pano} />`;
  else if (a === 'teklifler') page = html`<${Teklifler} key=${route} />`;
  else if (a === 'teklif') page = html`<${TeklifSayfasi} key=${route} id=${b} user=${user} />`;
  else if (a === 'musteriler') page = html`<${Musteriler} />`;
  else if (a === 'musteri') page = html`<${MusteriSayfasi} key=${b} id=${b} />`;
  else if (a === 'talepler') page = html`<${Talepler} />`;
  else if (a === 'talep') page = html`<${TalepSayfasi} key=${b} id=${b} />`;
  else if (a === 'gecmis') page = html`<${Gecmis} />`;
  else if (a === 'ayarlar') page = html`<${Ayarlar} user=${user} />`;
  else page = html`<${Pano} />`;
  const aktif = '/' + (a === 'teklif' ? 'teklifler' : a === 'musteri' ? 'musteriler' : a === 'talep' ? 'talepler' : a || 'pano');
  return html`<div class="app">
    ${navOpen && html`<div class="navscrim" onClick=${() => setNav(false)}></div>`}
    <aside class=${'side' + (navOpen ? ' open' : '')} aria-label="Ana menü">
      <div class="brand"><img src="/img/kose-is-guvenligi-beyaz.svg" alt="Köse İş Güvenliği" /></div>
      <nav class="nav">${MENU.map(([p, l, ic]) => html`<a href=${'#' + p} class=${aktif === p ? 'on' : ''} aria-current=${aktif === p ? 'page' : null}>${ic}<span>${l}</span></a>`)}</nav>
      <div class="grow"></div>
      <a class="btn d" href="#/teklif/yeni" style="margin:0 6px 14px;background:var(--red);border-color:var(--red)">${I.arti} Yeni teklif</a>
      <div class="me"><b>${user.name}</b><small>${user.email} · ${user.role === 'yonetici' ? 'Yönetici' : 'Satış'}</small>
        <button type="button" onClick=${onLogout}>Çıkış yap</button></div>
    </aside>
    <div class="main">
      <button class="ic burger" style="position:fixed;left:10px;top:14px;z-index:30;background:#fff;border-color:var(--line)" aria-label="Menüyü aç" onClick=${() => setNav(true)}>${I.menu}</button>
      ${page}
    </div>
  </div>`;
}

function Kok() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    setUnauthorizedHandler(() => setUser(u => { if (u) toast('Oturumunuz sona erdi, tekrar giriş yapın.', 'err'); return null; }));
    api('auth.me').then(r => setUser(r.user)).catch(e => { setUser(null); if (e.status !== 401) hataGoster(e); });
  }, []);
  const cikis = async () => { try { await api('auth.logout', { body: {} }); } catch { /* yoksay */ } setUser(null); go('/pano'); };
  return html`${user === undefined ? html`<div style="padding:40px" class="muted">Yükleniyor…</div>`
    : user ? html`<${Uygulama} user=${user} onLogout=${cikis} />` : html`<${Giris} onLogin=${setUser} />`}<${Toasts} />`;
}

render(html`<${Kok} />`, document.getElementById('app'));
