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

// Tarayıcıda gzip (yükleme sınırı aşılmasın)
async function gzipBuf(buf) {
  const u8 = new Uint8Array(buf);
  return u8[0] === 0x1f && u8[1] === 0x8b ? buf : await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
}
async function yedekOku(buf) {
  const u8 = new Uint8Array(buf);
  const raw = u8[0] === 0x1f && u8[1] === 0x8b ? await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(u8);
  return JSON.parse(raw);
}
const TUR_AD = { otomatik: 'Otomatik (günlük)', elle: 'Elle alındı', geri_yukleme_oncesi: 'Geri yükleme öncesi' };
const kb = n => n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const gunOnce = t => t ? Math.floor((Date.now() - new Date(t)) / 864e5) : null;

// Parçalı indirme / yükleme: Vercel tek istek/yanıt için 4,5 MB sınırı koyar; büyük yedekler parça parça aktarılır ve SHA-256 ile doğrulanır.
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
async function parcaliIndir(id, ilerleme) {
  const p = await api('backup.export.prepare', { body: id ? { id } : {} });
  const parcalar = [];
  for (let i = 0; i < p.parca; i++) {
    let r, deneme = 0;
    while (true) {
      r = await fetch(`/api/admin/?r=backup.export.part&token=${encodeURIComponent(p.token)}&i=${i}`, { credentials: 'same-origin' });
      if (r.ok || ++deneme >= 3) break;
      await new Promise(x => setTimeout(x, 800 * deneme));
    }
    if (!r.ok) throw new Error(`Yedek parçası indirilemedi (${i + 1}/${p.parca}). Tekrar deneyin.`);
    parcalar.push(await r.arrayBuffer()); ilerleme?.(`${i + 1}/${p.parca}`);
  }
  const blob = new Blob(parcalar, { type: 'application/gzip' });
  if (blob.size !== p.size || hex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())) !== p.sha256) throw new Error('İndirilen yedek doğrulanamadı (boyut/SHA-256 uyuşmuyor). Tekrar deneyin.');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = p.name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  return p;
}
async function parcaliYukle(gzBuf, ilerleme) {
  const PARCA = 2.5 * 1024 * 1024, n = Math.ceil(gzBuf.byteLength / PARCA); let token;
  for (let i = 0; i < n; i++) {
    const dil = new Uint8Array(gzBuf, i * PARCA, Math.min(PARCA, gzBuf.byteLength - i * PARCA));
    let s = ''; for (let k = 0; k < dil.length; k += 0x8000) s += String.fromCharCode.apply(null, dil.subarray(k, k + 0x8000));
    token = (await api('backup.upload.part', { body: { token, i, n, data: btoa(s) } })).token; ilerleme?.(`${i + 1}/${n}`);
  }
  return { upload: token, sha256: hex(await crypto.subtle.digest('SHA-256', gzBuf)) };
}

function Bildirim() {
  const { data, error } = useApi('notify.status');
  const [r, setR] = useState(null), [busy, setBusy] = useState(false);
  const dene = async () => { setBusy(true); setR(null); try { setR(await api('notify.test', { body: {} })); } catch (e) { hataGoster(e); } finally { setBusy(false); } };
  return html`<div class="card mt" data-bildirim><div class="hd"><h2>Web talebi e-posta bildirimi</h2></div><div class="bd small frow">
    ${error ? html`<div class="ferr">${error.message}</div>` : !data ? html`<span class="muted">Yükleniyor…</span>` : html`
      <div>Web sitesi teklif formu: ${data.form_acik ? html`<b style="color:var(--ok)">Açık</b>` : html`<b>Kapalı</b> <span class="muted">(KVKK onayı sonrası açılacak)</span>`}</div>
      <div>Bildirim ayarları: ${data.ayarli ? html`<b style="color:var(--ok)">Tamam</b> — alıcı: ${data.alicilar.join(', ')}` : html`<b style="color:var(--warn)">Eksik</b> — ${data.eksik.join(', ')}`}</div>
      <div class="btns"><button class="btn" disabled=${busy || !data.ayarli} onClick=${dene}>${busy ? 'Gönderiliyor…' : 'Deneme bildirimi gönder'}</button></div>
      ${r && html`<div class=${'tag-ro'} role="status">${r.durum === 'gonderildi'
        ? html`<span>Gönderildi: ${(r.kabul || []).join(', ')} · sunucu ${r.sunucu} (${r.guvenlik}) · bağlantı ${r.baglanti_ms} ms${r.red?.length ? ` · reddedilen: ${r.red.join(', ')}` : ''}</span>`
        : html`<span>Gönderilemedi: ${r.hata || r.eksik?.join(', ')}${r.kod ? ` (${r.kod})` : ''}${r.sunucu ? ` · ${r.sunucu} ${r.guvenlik}` : ''}</span>`}</div>`}
      <span class="muted">Deneme e-postası yalnızca yukarıdaki alıcılara gider ve müşteri bilgisi içermez.</span>`}
  </div></div>`;
}

function Yedek() {
  const inp = useRef();
  const { data, reload } = useApi('backups');
  const [busy, setBusy] = useState(false);
  const [durum, setDurum] = useState('');
  const indir = async id => {
    setBusy(true);
    try { const p = await parcaliIndir(id, x => setDurum(`İndiriliyor… ${x}`)); toast(`Yedek indirildi (${kb(p.size)}, doğrulandı)`, 'ok'); reload(); }
    catch (e) { hataGoster(e); } finally { setBusy(false); setDurum(''); }
  };
  const geriYukle = async (body, ozet, capraz) => {
    if (!await onayla({ title: 'Yedeği geri yükle', danger: true, ok: 'Geri yükle',
      text: `Mevcut müşteri, teklif ve talep kayıtları silinip yedekteki kayıtlarla değiştirilecek.\n\n${ozet}\n\nKullanıcı hesapları değişmez. İşlemden hemen önce mevcut durumun yedeği otomatik alınır; gerekirse ona geri dönebilirsiniz.` })) return;
    setBusy(true);
    try {
      if (body.dosyaBuf) { const buf = body.dosyaBuf; body = await parcaliYukle(buf, x => setDurum(`Yükleniyor… ${x}`)); body.dosyaBuf = undefined; setDurum('Geri yükleniyor…'); }
      const r = await api('backup.import', { body: { ...body, confirm: 'GERİ YÜKLE', ...(capraz ? { capraz_onay: true } : {}) } });
      toast(`Yedek geri yüklendi (önceki durum #${r.onceki_yedek} olarak saklandı)`, 'ok'); reload();
    } catch (e) {
      if (e.status === 409 && !capraz && await onayla({ title: 'Farklı ortamdan yedek', danger: true, ok: 'Yine de yükle', text: e.message + '\n\nBu yedeği gerçekten bu veritabanına yüklemek istiyor musunuz?' })) { setBusy(false); return geriYukle(body, ozet, true); }
      hataGoster(e);
    } finally { setBusy(false); setDurum(''); }
  };
  const dosyadan = async file => {
    if (!file) return;
    let d, gzBuf;
    try { const buf = await file.arrayBuffer(); d = await yedekOku(buf); gzBuf = await gzipBuf(buf); } catch { return toast('Dosya okunamadı', 'err'); }
    if (d?.format !== 'kose-yonetim-yedek') return toast('Geçerli bir yedek dosyası değil', 'err');
    const n = Object.entries(d.tables || {}).filter(([k]) => ['customers', 'quotes', 'requests', 'request_files'].includes(k)).map(([k, v]) => `${{ customers: 'Müşteri', quotes: 'Teklif', requests: 'Talep', request_files: 'Talep dosyası' }[k]}: ${v.length}`).join(' · ');
    const tarih = d.created_at; d = null;
    geriYukle({ dosyaBuf: gzBuf }, `Yedek tarihi: ${zamanYaz(tarih)}\n${n}\nDosya: ${kb(gzBuf.byteLength)}`);
  };
  const al = async () => { setBusy(true); try { await api('backup.snapshot', { body: {} }); toast('Yedek alındı', 'ok'); reload(); } catch (e) { hataGoster(e); } finally { setBusy(false); } };
  const sonIndirme = gunOnce(data?.son_indirme);
  return html`<div class="card"><div class="hd"><h2>Yedekleme</h2><span class="sp"></span><button class="btn s d" disabled=${busy} onClick=${al}>${I.kaydet} Şimdi yedek al</button></div><div class="bd frow">
    <p class="small muted" style="margin:0">Üretimde her gece otomatik yedek alınır (son 14 gün saklanır). Her geri yüklemeden önce de mevcut durum yedeklenir. Yedekler müşterileri, teklifleri, teklif görsellerini, talepleri, ayarları ve işlem geçmişini içerir; şifreler dahil edilmez.</p>
    ${data && (sonIndirme === null || sonIndirme > 7) && html`<div class="tag-ro">${I.uyari}<span>${sonIndirme === null ? 'Henüz bilgisayara yedek indirilmedi.' : `Son yedek indirmesi ${sonIndirme} gün önce.`} Haftada bir yedeği indirip veritabanı dışında (bilgisayar / harici disk) saklayın.</span></div>`}
    ${data ? (data.rows.length ? html`<div class="tbl-wrap"><table class="tbl resp"><thead><tr><th>Tarih</th><th>Tür</th><th class="r">Boyut</th><th>İçerik</th><th></th></tr></thead><tbody>
      ${data.rows.map(b => html`<tr><td data-l="Tarih" class="small">${zamanYaz(b.created_at)}</td><td data-l="Tür">${TUR_AD[b.kind]}${b.user_name ? html`<div class="small muted">${b.user_name}</div>` : ''}</td>
        <td data-l="Boyut" class="r num small">${kb(b.size)}${b.dosya_boyut > 0 ? html`<div class="muted">+ ${kb(b.dosya_boyut)} dosya</div>` : ''}</td><td data-l="İçerik" class="small muted">${b.counts.customers ?? 0} müşteri · ${b.counts.quotes ?? 0} teklif</td>
        <td class="r"><div class="btns" style="justify-content:flex-end"><button class="btn s" disabled=${busy} onClick=${() => indir(b.id)}>${I.indir} İndir</button>
          <button class="btn s danger" disabled=${busy} onClick=${() => geriYukle({ snapshot_id: b.id }, `Yedek: ${zamanYaz(b.created_at)} · ${TUR_AD[b.kind]}`)}>Geri yükle</button></div></td></tr>`)}
      </tbody></table></div>` : html`<p class="small muted" style="margin:0">Henüz veritabanı yedeği yok.</p>`) : html`<div class="skel" style="height:40px"></div>`}
    ${durum && html`<div class="tag-ro" role="status">${durum}</div>`}
    ${data?.depo && html`<p class="small muted" style="margin:0">Veritabanındaki yedeklerin kapladığı alan: ${kb(Number(data.depo.yedek) + Number(data.depo.dosya))} (yüklenen dosyalar yedekler arasında tek kopya saklanır).</p>`}
    <div class="btns"><button class="btn" disabled=${busy} onClick=${() => indir(null)}>${I.indir} Güncel yedeği indir (.json.gz)</button>
      <button class="btn danger" disabled=${busy} onClick=${() => inp.current.click()}>Dosyadan geri yükle…</button>
      <input ref=${inp} type="file" accept=".gz,.json,application/gzip,application/json" hidden onChange=${e => { dosyadan(e.target.files[0]); e.target.value = ''; }} /></div>
  </div></div>`;
}

// Gerçek ortamda güvenlik ve hesaplama kontrolleri (yalnızca test/önizleme veritabanı)
async function tarayiciKontrolleri() {
  const out = [];
  const k = (ad, ok, ayrinti = '') => out.push({ ad, ok: !!ok, ayrinti });
  k('Oturum çerezi JavaScript ile okunamaz (HttpOnly)', !document.cookie.includes('kose_yonetim'));
  const anon = await fetch('/api/admin/?r=customers', { credentials: 'omit' });
  k('Çerezsiz istek gerçek sunucuda 401', anon.status === 401, `durum ${anon.status}`);
  const csrf = await fetch('/api/admin/?r=customer.save', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{"company":"x"}' });
  k('CSRF başlığı olmayan yazma isteği gerçek sunucuda 403', csrf.status === 403, `durum ${csrf.status}`);
  const me = await fetch('/api/admin/?r=auth.me', { credentials: 'same-origin' });
  k('API yanıtı önbelleğe alınmaz (no-store)', (me.headers.get('cache-control') || '').includes('no-store'));
  k('API yanıtı arama motorlarına kapalı (noindex)', (me.headers.get('x-robots-tag') || '').includes('noindex'));
  k('Bağlantı HTTPS', location.protocol === 'https:' || location.hostname === 'localhost', location.protocol);
  return out;
}

function Sistem() {
  const { data } = useApi('system.info');
  const [r, setR] = useState(null);
  const [busy, setBusy] = useState(false);
  const calistir = async () => {
    setBusy(true); setR(null);
    try { const s = await api('system.test', { body: {} }); const t = await tarayiciKontrolleri(); const sonuc = [...t, ...s.sonuc]; setR({ ...s, sonuc, gecti: sonuc.every(x => x.ok) }); }
    catch (e) { hataGoster(e); } finally { setBusy(false); }
  };
  if (!data) return null;
  const test = data.ortam === 'test';
  return html`<div class="card"><div class="hd"><h2>Sistem</h2><span class="sp"></span><span class=${'badge ' + (test ? 'b-revizyon' : 'b-onaylandi')}><i></i>${test ? 'Test veritabanı' : 'Üretim veritabanı'}</span></div><div class="bd frow">
    <dl class="kv small"><dt>Dağıtım</dt><dd>${data.vercel_env}${data.dal ? ` · ${data.dal}` : ''}${data.commit ? ` · ${data.commit}` : ''}</dd>
      <dt>Katalog</dt><dd>${data.katalog.urun} ürün, ${data.katalog.varyant} varyant kodu (ürün sayfalarından otomatik; sürüm ${data.katalog.surum})</dd></dl>
    ${test ? html`<div><button class="btn d" disabled=${busy} onClick=${calistir}>${I.kalkan} ${busy ? 'Test çalışıyor…' : 'Sistem testini çalıştır'}</button>
        <span class="small muted" style="margin-left:8px">Oturum, yetki, eşzamanlı numara, fiyat hesabı ve şifre deneme sınırı bu ortamda sınanır; geçici kayıtlar silinir.</span></div>
      ${r && html`<div class=${'tag-ro' + (r.gecti ? ' ok' : '')}>${r.gecti ? I.tamam : I.uyari}<span><b>${r.sonuc.filter(x => x.ok).length} / ${r.sonuc.length} kontrol geçti</b>${r.vercel ? ` · Vercel${r.bolge ? ' (' + r.bolge + ')' : ''}` : ' · yerel'}</span></div>
        <ul class="testlist">${r.sonuc.map(x => html`<li class=${x.ok ? 'ok' : 'no'}><span>${x.ok ? '✓' : '✕'}</span>${x.ad}${x.ayrinti && html` <small class="muted">${x.ayrinti}</small>`}</li>`)}</ul>`}`
    : html`<p class="small muted" style="margin:0">Sistem testi üretim veritabanında çalıştırılmaz; geçici test kayıtları oluşturduğu için yalnızca test/önizleme ortamında kullanılabilir.</p>`}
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
        <p class="small muted" style="margin:6px 0 0">KVKK aydınlatma metninde (veri sorumlusu) gösterilenler — boş bırakılan isteğe bağlı alanlar metinde yer almaz:</p>
        ${F('firma', 'ticari_unvan', 'Ticari unvan / şahıs işletmesinde sahibinin adı soyadı')}
        <div class="grid g2">${F('firma', 'posta_kodu', 'Posta kodu')}${F('firma', 'kep', 'KEP adresi (isteğe bağlı)')}${F('firma', 'mersis', 'MERSİS no (isteğe bağlı)')}</div>
      </div></div>
      <div class="card"><div class="hd"><h2>Teklif varsayılanları</h2></div><div class="bd frow">
        <div class="grid g2">${F('teklif', 'onek', 'Teklif no öneki', { hint: 'Örn. TKL → TKL-2026-0001' })}${F('teklif', 'gecerlilik_gun', 'Geçerlilik (gün)', { type: 'number' })}
          ${F('teklif', 'kdv', 'KDV oranı (%)')}
          <${Alan} label="Varsayılan para birimi"><select class="in" disabled=${!yon} value=${f.teklif.para} onChange=${e => set({ ...f, teklif: { ...f.teklif, para: e.target.value } })}>${PARA_BIRIMLERI.map(p => html`<option value=${p}>${PARA_AD[p]}</option>`)}</select></${Alan}>
          <${Alan} label="Fiyatlar"><select class="in" disabled=${!yon} value=${f.teklif.kdv_modu} onChange=${e => set({ ...f, teklif: { ...f.teklif, kdv_modu: e.target.value } })}><option value="haric">KDV hariç</option><option value="dahil">KDV dahil</option></select></${Alan}></div>
        <p class="small muted" style="margin:0">Stok durumu varsayılan olarak "Teyit edilecek" gelir ve her teklifte kalem bazında teyit edilir.</p>
        <div class="grid g3">${F('teklif', 'odeme', 'Ödeme')}${F('teklif', 'kargo', 'Kargo')}${F('teklif', 'teslimat', 'Sevkiyat')}</div>
        ${F('teklif', 'kosullar', 'Teklif koşulları', { ta: true })}
      </div></div>
    </div>
    <div class="grid g2 mt">
      <div>${yon && html`<${Kullanicilar} me=${user} />`}<${SifreDegistir} /></div>
      <div>${yon && html`<${Yedek} /><${Bildirim} /><${Sistem} />`}</div>
    </div>
  </${Sayfa}>`;
}

export function Gecmis() {
  const [ent, setEnt] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, reload } = useApi('audit', { entity: ent, page });
  const link = r => !r.entity_id ? null : r.entity === 'teklif' ? `#/teklif/${r.entity_id}` : r.entity === 'musteri' ? `#/musteri/${r.entity_id}` : r.entity === 'talep' ? `#/talep/${r.entity_id}` : null;
  return html`<${Sayfa} title="İşlem geçmişi" crumb="Tüm kullanıcı işlemleri kayıt altındadır">
    <div class="chips mb">${[['', 'Tümü'], ['teklif', 'Teklifler'], ['musteri', 'Müşteriler'], ['talep', 'Talepler'], ['kullanici', 'Kullanıcı / giriş'], ['video', 'Videolar'], ['ayar', 'Ayarlar'], ['yedek', 'Yedek']].map(([k, l]) => html`<button class=${'chip' + (ent === k ? ' on' : '')} onClick=${() => { setEnt(k); setPage(1); }}>${l}</button>`)}</div>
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
