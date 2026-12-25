import { html, useState, useEffect, useRef, api, useApi, Sayfa, Yukleniyor, Hata, Modal, Alan, Bos, I, toast, hataGoster, zamanYaz, onayla, dosyaIndir } from './ui.js';
import { PARA_BIRIMLERI, PARA_AD } from './hesap.js';
import { ISLEM_AD, islemOzet } from './sayfa-pano.js';
import { ayarSifirla } from './sayfa-teklif.js';

function SifreDegistir() {
  const [f, set] = useState({ old: '', new: '', new2: '' });
  const kaydet = async () => {
    if (f.new !== f.new2) return toast('Yeni şifreler eşleşmiyor', 'err');
    try { await api('auth.password', { body: { old: f.old, new: f.new } }); set({ old: '', new: '', new2: '' }); toast('Şifre değiştirildi; diğer oturumlar kapatıldı', 'ok'); }
    catch (e) { hataGoster(e); }
  };
  return html`<div class="card"><div class="hd"><h2>Şifre değiştir</h2></div><div class="bd frow">
    <${Alan} label="Mevcut şifre"><input class="in" type="password" autocomplete="current-password" value=${f.old} onInput=${e => set({ ...f, old: e.target.value })} /></${Alan}>
    <div class="grid g2"><${Alan} label="Yeni şifre" hint="En az 10 karakter, harf ve rakam"><input class="in" type="password" autocomplete="new-password" value=${f.new} onInput=${e => set({ ...f, new: e.target.value })} /></${Alan}>
    <${Alan} label="Yeni şifre (tekrar)"><input class="in" type="password" autocomplete="new-password" value=${f.new2} onInput=${e => set({ ...f, new2: e.target.value })} /></${Alan}></div>
    <div><button class="btn d" disabled=${!f.old || !f.new} onClick=${kaydet}>Şifreyi değiştir</button></div></div></div>`;
}

function Kullanicilar({ me }) {
  const { data, reload } = useApi('users');
  const [f, set] = useState(null);
  const kaydet = async () => {
    try { await api('user.save', { body: f }); toast('Kaydedildi', 'ok'); set(null); reload(); } catch (e) { hataGoster(e); }
  };
  return html`<div class="card"><div class="hd"><h2>Kullanıcılar</h2><span class="sp"></span><button class="btn s" onClick=${() => set({ name: '', email: '', role: 'satis', password: '', active: true })}>${I.arti} Kullanıcı ekle</button></div>
    ${data && html`<div class="tbl-wrap"><table class="tbl resp"><thead><tr><th>Ad</th><th>E-posta</th><th>Rol</th><th>Son giriş</th><th></th></tr></thead><tbody>
      ${data.rows.map(u => html`<tr><td data-l="Ad"><b>${u.name}</b>${!u.active && html` <span class="badge b-reddedildi">Pasif</span>`}</td><td data-l="E-posta">${u.email}</td>
        <td data-l="Rol">${u.role === 'yonetici' ? 'Yönetici' : 'Satış'}</td><td data-l="Son giriş">${zamanYaz(u.last_login)}</td>
        <td class="r"><button class="btn s" onClick=${() => set({ ...u, password: '' })}>Düzenle</button></td></tr>`)}</tbody></table></div>`}
    <div class="bd small muted">Satış rolü teklif, müşteri ve talep işlemlerini yapabilir; ayarlar, kullanıcılar ve yedek yalnızca yöneticidedir.</div>
    ${f && html`<${Modal} title=${f.id ? 'Kullanıcıyı düzenle' : 'Yeni kullanıcı'} onClose=${() => set(null)} footer=${html`<button class="btn" onClick=${() => set(null)}>Vazgeç</button><button class="btn p" onClick=${kaydet}>Kaydet</button>`}>
      <div class="frow">
        <${Alan} label="Ad soyad" req><input class="in" value=${f.name} onInput=${e => set({ ...f, name: e.target.value })} /></${Alan}>
        <${Alan} label="E-posta" req><input class="in" type="email" disabled=${!!f.id} value=${f.email} onInput=${e => set({ ...f, email: e.target.value })} /></${Alan}>
        <${Alan} label="Rol"><select class="in" value=${f.role} disabled=${f.id === me.id} onChange=${e => set({ ...f, role: e.target.value })}><option value="satis">Satış</option><option value="yonetici">Yönetici</option></select></${Alan}>
        <${Alan} label=${f.id ? 'Yeni şifre (değiştirmek için)' : 'Şifre'} hint="En az 10 karakter, harf ve rakam"><input class="in" type="password" autocomplete="new-password" value=${f.password} onInput=${e => set({ ...f, password: e.target.value })} /></${Alan}>
        ${f.id && f.id !== me.id && html`<label class="chk"><input type="checkbox" checked=${f.active} onChange=${e => set({ ...f, active: e.target.checked })} /> Hesap etkin</label>`}
      </div></${Modal}>`}
  </div>`;
}

function Yedek() {
  const inp = useRef();
  const [busy, setBusy] = useState(false);
  const yukle = async file => {
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch { return toast('Dosya okunamadı', 'err'); }
    if (data?.format !== 'kose-yonetim-yedek') return toast('Geçerli bir yedek dosyası değil', 'err');
    const n = Object.entries(data.tables || {}).filter(([k]) => k !== 'users').map(([k, v]) => `${k}: ${v.length}`).join(', ');
    if (!await onayla({ title: 'Yedeği geri yükle', text: `Mevcut tüm müşteri, teklif ve talep kayıtları SİLİNİP yedekteki kayıtlarla değiştirilecek.\n\nYedek tarihi: ${zamanYaz(data.created_at)}\n${n}\n\nKullanıcı hesapları değişmez.`, ok: 'Geri yükle', danger: true })) return;
    setBusy(true);
    try { await api('backup.import', { body: { data, confirm: 'GERİ YÜKLE' } }); toast('Yedek geri yüklendi', 'ok'); }
    catch (e) { hataGoster(e); } finally { setBusy(false); }
  };
  return html`<div class="card"><div class="hd"><h2>Yedekleme</h2></div><div class="bd frow">
    <p class="small muted" style="margin:0">Yedek; müşterileri, teklifleri (kalemler ve revizyonlarla), talepleri, ayarları ve işlem geçmişini JSON dosyası olarak indirir. Şifreler yedeğe dahil edilmez.</p>
    <div class="btns"><a class="btn d" href="/api/admin?r=backup.export">${I.indir} Yedek indir</a>
      <a class="btn" href="/api/admin?r=backup.export&files=1">${I.indir} Talep dosyalarıyla birlikte indir</a>
      <button class="btn danger" disabled=${busy} onClick=${() => inp.current.click()}>Yedekten geri yükle…</button>
      <input ref=${inp} type="file" accept=".json,application/json" hidden onChange=${e => { yukle(e.target.files[0]); e.target.value = ''; }} /></div>
    <p class="small muted" style="margin:0">Öneri: haftada bir yedek indirip güvenli bir yerde saklayın. Veritabanı sağlayıcısının otomatik yedeği de ayrıca açık tutulmalıdır.</p>
  </div></div>`;
}

export function Ayarlar({ user }) {
  const yon = user.role === 'yonetici';
  const { data, error, reload } = useApi('settings');
  const [f, set] = useState(null);
  const [err, setErr] = useState({});
  useEffect(() => { if (data) set(JSON.parse(JSON.stringify(data))); }, [data]);
  const kaydet = async () => {
    try { const r = await api('settings.save', { body: f }); set(r); ayarSifirla(); setErr({}); toast('Ayarlar kaydedildi', 'ok'); }
    catch (e) { setErr(e.fields || {}); hataGoster(e); }
  };
  if (error) return html`<${Sayfa} title="Ayarlar"><${Hata} e=${error} retry=${reload} /></${Sayfa}>`;
  if (!f) return html`<${Sayfa} title="Ayarlar"><${Yukleniyor} /></${Sayfa}>`;
  const F = (grp, k, label, o = {}) => html`<${Alan} label=${label} err=${err[k]} hint=${o.hint}>${o.ta
    ? html`<textarea class="in" disabled=${!yon} value=${f[grp][k] ?? ''} onInput=${e => set({ ...f, [grp]: { ...f[grp], [k]: e.target.value } })}></textarea>`
    : html`<input class="in" disabled=${!yon} type=${o.type || 'text'} value=${f[grp][k] ?? ''} onInput=${e => set({ ...f, [grp]: { ...f[grp], [k]: e.target.value } })} />`}</${Alan}>`;
  return html`<${Sayfa} title="Ayarlar" actions=${yon && html`<button class="btn p" onClick=${kaydet}>${I.kaydet} Kaydet</button>`}>
    ${!yon && html`<div class="tag-ro">${I.uyari} Ayarları yalnızca yönetici değiştirebilir.</div>`}
    <div class="grid g2">
      <div class="card"><div class="hd"><h2>Firma bilgileri (PDF)</h2></div><div class="bd frow">
        ${F('firma', 'unvan', 'Firma unvanı')}${F('firma', 'adres', 'Adres')}
        <div class="grid g2">${F('firma', 'telefon', 'Telefon')}${F('firma', 'whatsapp', 'WhatsApp (ülke koduyla)')}${F('firma', 'eposta', 'E-posta')}${F('firma', 'web', 'Web')}
        ${F('firma', 'vergi_dairesi', 'Vergi dairesi')}${F('firma', 'vergi_no', 'Vergi no')}</div>
        ${F('firma', 'iban', 'IBAN (isteğe bağlı)')}
      </div></div>
      <div class="card"><div class="hd"><h2>Teklif varsayılanları</h2></div><div class="bd frow">
        <div class="grid g2">${F('teklif', 'onek', 'Teklif no öneki', { hint: 'Örn. TKL → TKL-2026-0001' })}${F('teklif', 'gecerlilik_gun', 'Geçerlilik (gün)', { type: 'number' })}
          ${F('teklif', 'kdv', 'KDV oranı (%)')}
          <${Alan} label="Varsayılan para birimi"><select class="in" disabled=${!yon} value=${f.teklif.para} onChange=${e => set({ ...f, teklif: { ...f.teklif, para: e.target.value } })}>${PARA_BIRIMLERI.map(p => html`<option value=${p}>${PARA_AD[p]}</option>`)}</select></${Alan}>
          <${Alan} label="Fiyatlar"><select class="in" disabled=${!yon} value=${f.teklif.kdv_modu} onChange=${e => set({ ...f, teklif: { ...f.teklif, kdv_modu: e.target.value } })}><option value="haric">KDV hariç</option><option value="dahil">KDV dahil</option></select></${Alan}>
          ${F('teklif', 'stok', 'Varsayılan stok durumu')}</div>
        <div class="grid g3">${F('teklif', 'odeme', 'Ödeme')}${F('teklif', 'kargo', 'Kargo')}${F('teklif', 'teslimat', 'Sevkiyat')}</div>
        ${F('teklif', 'kosullar', 'Teklif koşulları', { ta: true })}
      </div></div>
    </div>
    <div class="grid g2 mt">
      <div>${yon && html`<${Kullanicilar} me=${user} />`}<${SifreDegistir} /></div>
      <div>${yon && html`<${Yedek} />`}</div>
    </div>
  </${Sayfa}>`;
}

export function Gecmis() {
  const [ent, setEnt] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, reload } = useApi('audit', { entity: ent, page });
  const link = r => r.entity === 'teklif' ? `#/teklif/${r.entity_id}` : r.entity === 'musteri' ? `#/musteri/${r.entity_id}` : r.entity === 'talep' ? `#/talep/${r.entity_id}` : null;
  return html`<${Sayfa} title="İşlem geçmişi" crumb="Tüm kullanıcı işlemleri kayıt altındadır">
    <div class="chips mb">${[['', 'Tümü'], ['teklif', 'Teklifler'], ['musteri', 'Müşteriler'], ['talep', 'Talepler'], ['kullanici', 'Kullanıcı / giriş'], ['ayar', 'Ayarlar'], ['yedek', 'Yedek']].map(([k, l]) => html`<button class=${'chip' + (ent === k ? ' on' : '')} onClick=${() => { setEnt(k); setPage(1); }}>${l}</button>`)}</div>
    ${error ? html`<${Hata} e=${error} retry=${reload} />` : !data ? html`<${Yukleniyor} />` : html`<div class="card">${data.rows.length ? html`<div class="tbl-wrap"><table class="tbl resp">
      <thead><tr><th>Zaman</th><th>Kullanıcı</th><th>İşlem</th><th>Ayrıntı</th><th>IP</th></tr></thead>
      <tbody>${data.rows.map(r => html`<tr><td data-l="Zaman" class="small">${zamanYaz(r.at)}</td><td data-l="Kullanıcı">${r.user_name || '—'}</td>
        <td data-l="İşlem">${link(r) ? html`<a href=${link(r)}>${ISLEM_AD[r.action] || r.action}</a>` : ISLEM_AD[r.action] || r.action}</td>
        <td data-l="Ayrıntı" class="small">${islemOzet(r) || '—'}</td><td data-l="IP" class="small muted">${r.ip || '—'}</td></tr>`)}</tbody></table></div>`
      : html`<${Bos} title="Kayıt yok" />`}
      <div class="bd row"><button class="btn s" disabled=${page === 1} onClick=${() => setPage(page - 1)}>Önceki</button><span class="small muted">Sayfa ${page}</span><button class="btn s" disabled=${!data.more} onClick=${() => setPage(page + 1)}>Sonraki</button></div>
    </div>`}
  </${Sayfa}>`;
}
