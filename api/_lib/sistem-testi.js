// Sistem testi (yalnızca test/önizleme veritabanında): gerçek Vercel ortamında ve gerçek Neon veritabanında
// oturum güvenliği, sunucu tarafı yetki, eşzamanlı teklif numarası, fiyat hesabı ve şifre deneme sınırını sınar.
// Geçici kayıtlar test sonunda silinir. Tarayıcı tarafındaki uçtan uca kontroller panelin "Sistem testi" sayfasındadır.
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { q, one, tx, beklenenOrtam } from './db.js';
import { hashPassword, login, logout, currentUser } from './auth.js';
import { hesapla } from '../../yonetim/js/hesap.js';
import { HttpError } from './valid.js';

function sahteIstek({ method = 'GET', r, body, headers = {}, cookie }) {
  const req = Readable.from([]);
  Object.assign(req, {
    method, url: `/api/admin?r=${encodeURIComponent(r)}`, query: { r }, body: body ?? (method === 'GET' ? undefined : {}),
    headers: { host: 'test.local', 'x-forwarded-for': '203.0.113.77', 'user-agent': 'sistem-testi', ...(cookie ? { cookie } : {}), ...headers },
    socket: { remoteAddress: '203.0.113.77' },
  });
  return req;
}
function sahteYanit() {
  const h = {};
  return {
    statusCode: 200, headers: h, body: '',
    setHeader(k, v) { h[k.toLowerCase()] = v; }, getHeader(k) { return h[k.toLowerCase()]; },
    end(b) { this.body = b == null ? '' : String(b); this.done = true; },
  };
}

export async function sistemTesti() {
  if (beklenenOrtam() === 'uretim') throw new HttpError(403, 'Sistem testi yalnızca test/önizleme veritabanında çalışır.');
  const { default: handler } = await import('../admin.js');
  const cagir = async opts => { const res = sahteYanit(); await handler(sahteIstek(opts), res); let j = null; try { j = JSON.parse(res.body); } catch { /* */ } return { status: res.statusCode, json: j, res }; };
  const sonuc = [];
  const kontrol = (ad, ok, ayrinti = '') => sonuc.push({ ad, ok: !!ok, ayrinti });
  const tag = 'sistemtest-' + crypto.randomBytes(4).toString('hex');
  const email = `${tag}@ornek.invalid`;
  const pw = crypto.randomBytes(18).toString('base64url') + '9a';
  let uid = null;
  const ip = `198.51.100.${1 + crypto.randomInt(200)}`;
  try {
    // --- Oturum güvenliği
    uid = (await one(`INSERT INTO users(email,name,role,pass_hash) VALUES ($1,$2,'satis',$3) RETURNING id`, [email, 'Sistem Testi (geçici)', hashPassword(pw)])).id;
    const lres = sahteYanit();
    await login(sahteIstek({ method: 'POST', r: 'auth.login' }), lres, email, pw);
    const ck = String(lres.getHeader('set-cookie') || '');
    kontrol('Oturum çerezi HttpOnly', /;\s*HttpOnly/i.test(ck));
    kontrol('Oturum çerezi SameSite=Strict', /;\s*SameSite=Strict/i.test(ck));
    kontrol('Oturum çerezi Secure (HTTPS)', process.env.VERCEL !== '1' || /;\s*Secure/i.test(ck), process.env.VERCEL === '1' ? '' : 'Yerel ortamda Secure aranmadı');
    const token = (ck.match(/kose_yonetim=([^;]+)/) || [])[1];
    const cookie = `kose_yonetim=${token}`;
    const tok = await one('SELECT token_hash FROM sessions s WHERE user_id=$1', [uid]);
    kontrol('Oturum anahtarı veritabanında düz metin değil (özet)', tok && tok.token_hash !== token && tok.token_hash.length === 64);
    const me = await currentUser(sahteIstek({ cookie }), sahteYanit());
    kontrol('Geçerli oturum kullanıcıyı tanır', me && me.id === uid);
    const sahte = await currentUser(sahteIstek({ cookie: 'kose_yonetim=' + crypto.randomBytes(32).toString('base64url') }), sahteYanit());
    kontrol('Uydurma oturum anahtarı reddedilir', !sahte);

    // --- Sunucu tarafı yetkilendirme
    const yetkisiz = await cagir({ r: 'customers' });
    kontrol('Oturumsuz veri isteği 401', yetkisiz.status === 401);
    const csrf = await cagir({ method: 'POST', r: 'customer.save', cookie, body: { company: 'x' } });
    kontrol('CSRF başlığı olmayan yazma isteği 403', csrf.status === 403);
    const kaynak = await cagir({ method: 'POST', r: 'customer.save', cookie, body: { company: 'x' }, headers: { 'x-kose-yonetim': '1', origin: 'https://saldirgan.example' } });
    kontrol('Başka siteden gelen yazma isteği 403', kaynak.status === 403);
    for (const [m, r, b] of [['GET', 'users'], ['POST', 'settings.save', {}], ['GET', 'backups'], ['POST', 'backup.import', { confirm: 'GERİ YÜKLE' }], ['POST', 'user.save', { name: 'x' }]]) {
      const x = await cagir({ method: m, r, cookie, body: b, headers: m === 'POST' ? { 'x-kose-yonetim': '1' } : {} });
      kontrol(`Satış rolü "${r}" işlemini yapamaz (403)`, x.status === 403, `durum ${x.status}`);
    }
    await q('UPDATE users SET must_change_password=true WHERE id=$1', [uid]);
    const zorunlu = await cagir({ r: 'customers', cookie });
    kontrol('Şifre değiştirmesi gereken kullanıcı veri göremez', zorunlu.status === 403);
    await q('UPDATE users SET must_change_password=false WHERE id=$1', [uid]);
    await logout(sahteIstek({ cookie }), sahteYanit());
    const cikis = await cagir({ r: 'customers', cookie });
    kontrol('Çıkıştan sonra eski oturum geçersiz', cikis.status === 401);

    // --- Şifre deneme sınırı
    const durumlar = [];
    for (let i = 0; i < 6; i++) {
      const x = await cagir({ method: 'POST', r: 'auth.login', body: { email, password: 'yanlis-' + i }, headers: { 'x-kose-yonetim': '1', 'x-forwarded-for': ip } });
      durumlar.push(x.status);
    }
    kontrol('5 hatalı denemeden sonra giriş kilitlenir (429)', durumlar.slice(0, 5).every(s => s === 401) && durumlar[5] === 429, durumlar.join(', '));
    const dogruAmaKilitli = await cagir({ method: 'POST', r: 'auth.login', body: { email, password: pw }, headers: { 'x-kose-yonetim': '1', 'x-forwarded-for': ip } });
    kontrol('Kilitliyken doğru şifre de reddedilir', dogruAmaKilitli.status === 429);

    // --- Eşzamanlı teklif numarası (ayrı bir sayaç: 2099 yılı)
    const yil = '2099';
    await q('DELETE FROM counters WHERE name=$1', ['teklif-' + yil]);
    const N = 24;
    const nolar = await Promise.all(Array.from({ length: N }, () => tx(db => db.one(`INSERT INTO counters(name,value) VALUES ($1,1)
      ON CONFLICT (name) DO UPDATE SET value=counters.value+1 RETURNING value`, ['teklif-' + yil]).then(r => r.value))));
    const tekil = new Set(nolar);
    kontrol(`${N} eşzamanlı numara isteğinde çakışma yok`, tekil.size === N && Math.max(...nolar) === N, `${tekil.size} farklı numara`);
    await q('DELETE FROM counters WHERE name=$1', ['teklif-' + yil]);

    // --- Fiyat hesabı (Hisar Makina kabul örneği + yuvarlama)
    const hisar = [['2', '2'], ['2', '2'], ['2', '6'], ['2', '4'], ['1', '7.50'], ['2', '3.50'], ['8', '5']].map(([qty, unit_price]) => ({ qty, unit_price, discount_pct: '0' }));
    const h = hesapla(hisar, { vat_rate: '20', vat_mode: 'haric', discount_pct: '0' });
    kontrol('Hisar örneği: 82,50 + 16,50 KDV = 99,00 USD', h.matrah === 8250 && h.kdv === 1650 && h.toplam === 9900 && h.kalem === 7 && h.adet === 19, `${h.matrah}/${h.kdv}/${h.toplam}`);
    const y = hesapla([{ qty: '3', unit_price: '0.3333', discount_pct: '12.5' }, { qty: '1.5', unit_price: '19.9999', discount_pct: '0' }], { vat_rate: '20', vat_mode: 'dahil', discount_pct: '7' });
    const db2 = await one(`SELECT round((3*0.3333*(1-0.125))*100)::int a, round(1.5*19.9999*100)::int b`);
    kontrol('Ondalıklı fiyat ve iskontolar sunucu veritabanıyla aynı yuvarlanır', y.satirlar[0].tutar === db2.a && y.satirlar[1].tutar === db2.b, `${y.satirlar.map(s => s.tutar)} / ${db2.a},${db2.b}`);
    kontrol('KDV dahil modda matrah + KDV = toplam', y.matrah + y.kdv === y.toplam);
  } catch (e) {
    kontrol('Test beklenmeyen hatayla durdu', false, e.message);
  } finally {
    if (uid) {
      await q('DELETE FROM sessions WHERE user_id=$1', [uid]);
      await q('DELETE FROM users WHERE id=$1', [uid]);
    }
    await q(`DELETE FROM login_attempts WHERE key LIKE $1 OR key LIKE $2 OR key LIKE $3`, [`%|${email}`, `${ip}|%`, '203.0.113.77|%']);
  }
  return { ortam: beklenenOrtam(), vercel: process.env.VERCEL === '1', bolge: process.env.VERCEL_REGION || null, sonuc, gecti: sonuc.every(s => s.ok) };
}
