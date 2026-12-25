// Yeni web talebinde YÖNETİCİYE e-posta bildirimi (SMTP; ücretli servis gerekmez — mevcut e-posta hesabı kullanılır).
// Alıcılar yalnızca ortam değişkeninden gelir; müşteriye hiçbir e-posta gönderilmez.
// E-postada müşteri belgesi, telefon ve e-posta adresi yer almaz; ayrıntılar yalnızca panelde (oturumla) görülür.
import nodemailer from 'nodemailer';

const SITE = 'https://www.koseisguvenligi.com';
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tekSatir = (t, n = 120) => String(t ?? '').replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
const EPOSTA = /^[^\s@<>()",;:]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function bildirimAyari(env = process.env) {
  const alicilar = String(env.TALEP_BILDIRIM_ALICI || '').split(',').map(x => x.trim()).filter(Boolean);
  const eksik = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'TALEP_BILDIRIM_ALICI'].filter(k => !env[k]);
  if (eksik.length) return { acik: false, eksik };
  if (!alicilar.length || alicilar.length > 5 || alicilar.some(a => !EPOSTA.test(a))) return { acik: false, eksik: ['TALEP_BILDIRIM_ALICI (geçersiz)'] };
  const port = Number(env.SMTP_PORT || 465);
  return {
    acik: true, alicilar,
    gonderen: env.TALEP_BILDIRIM_GONDEREN || env.SMTP_USER,
    smtp: {
      host: env.SMTP_HOST, port,
      secure: port === 465,
      requireTLS: port !== 465 && env.SMTP_TLS_ZORUNLU !== '0', // 587: STARTTLS zorunlu (yalnızca yerel testte kapatılır)
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      connectionTimeout: 6000, greetingTimeout: 6000, socketTimeout: 8000,
      disableFileAccess: true, disableUrlAccess: true,
    },
  };
}

export function bildirimIcerigi(t) {
  const link = `${SITE}/yonetim/#/talep/${t.id}`;
  const firma = tekSatir(t.firma, 120);
  const satirlar = [
    ['Referans', t.ref], ['Firma', firma], ['Yetkili', tekSatir(t.yetkili, 80)],
    ['Dosya', t.dosyaSayisi ? `${t.dosyaSayisi} dosya` : 'yok'], ['Teklif sepeti', t.sepetSayisi ? `${t.sepetSayisi} ürün` : 'yok'],
    ['Okunan kalem', String(t.satirSayisi)],
  ];
  return {
    subject: tekSatir(`Yeni web teklif talebi ${t.ref} — ${firma}`, 160),
    text: `Web sitesinden yeni bir teklif talebi geldi.\n\n${satirlar.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nİncelemek için panel: ${link}\n\nBu bir bildirimdir; müşteriye otomatik yanıt veya teklif gönderilmedi. Belgeler ve iletişim bilgileri yalnızca panelde görülebilir.`,
    html: `<div style="font:15px/1.5 Arial,sans-serif;color:#16171a"><p>Web sitesinden yeni bir teklif talebi geldi.</p>
<table style="border-collapse:collapse">${satirlar.map(([k, v]) => `<tr><td style="padding:4px 14px 4px 0;color:#585b63">${esc(k)}</td><td style="padding:4px 0"><b>${esc(v)}</b></td></tr>`).join('')}</table>
<p style="margin:18px 0"><a href="${esc(link)}" style="background:#c8101c;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:bold">Talebi panelde aç</a></p>
<p style="color:#585b63;font-size:13px">Bu bir bildirimdir; müşteriye otomatik yanıt veya teklif gönderilmedi. Belgeler ve iletişim bilgileri yalnızca panelde görülebilir.</p></div>`,
  };
}

let _tasiyici = null; // testler için değiştirilebilir
export const _testTasiyici = t => { _tasiyici = t; };

// Hata talebi etkilemez: sonuç { durum: 'gonderildi' | 'ayarsiz' | 'hata', ... } döner, asla fırlatmaz.
export async function yoneticiyeBildir(t, env = process.env) {
  const a = bildirimAyari(env);
  if (!a.acik) return { durum: 'ayarsiz', eksik: a.eksik };
  try {
    const tasiyici = _tasiyici || nodemailer.createTransport(a.smtp);
    const ic = bildirimIcerigi(t);
    const is = tasiyici.sendMail({ from: a.gonderen, to: a.alicilar, ...ic, headers: { 'Auto-Submitted': 'auto-generated', 'X-Kose-Talep': t.ref } });
    const r = await Promise.race([is, new Promise((_, no) => setTimeout(() => no(new Error('zaman aşımı (9 sn)')), 9000))]);
    return { durum: 'gonderildi', alici: a.alicilar.length, id: tekSatir(r?.messageId, 120) };
  } catch (e) {
    return { durum: 'hata', hata: tekSatir(e?.message || e, 200) };
  }
}

// Panelden bağlantı ve teslim denemesi: yalnızca ortam değişkenindeki alıcılara, müşteri bilgisi içermeyen bir deneme e-postası.
export async function denemeBildirimi(kim, env = process.env) {
  const a = bildirimAyari(env);
  if (!a.acik) return { durum: 'ayarsiz', eksik: a.eksik };
  const ozet = { alicilar: a.alicilar, gonderen: a.gonderen, sunucu: `${a.smtp.host}:${a.smtp.port}`, guvenlik: a.smtp.secure ? 'SSL/TLS' : 'STARTTLS' };
  try {
    const tasiyici = _tasiyici || nodemailer.createTransport(a.smtp);
    const t0 = Date.now();
    if (tasiyici.verify) await Promise.race([tasiyici.verify(), new Promise((_, no) => setTimeout(() => no(new Error('zaman aşımı (9 sn)')), 9000))]);
    const baglanti = Date.now() - t0;
    const zaman = new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
    const r = await Promise.race([tasiyici.sendMail({
      from: a.gonderen, to: a.alicilar, headers: { 'Auto-Submitted': 'auto-generated' },
      subject: 'Deneme bildirimi — Köse İş Güvenliği yönetim paneli',
      text: `Bu bir deneme e-postasıdır.\n\nWeb sitesinden yeni teklif talebi geldiğinde bildirimler bu adrese gönderilecek.\nDeneme zamanı: ${zaman}\nGönderen kullanıcı: ${tekSatir(kim, 80)}\n\nMüşteri bilgisi içermez.`,
      html: `<div style="font:15px/1.5 Arial,sans-serif;color:#16171a"><p><b>Bu bir deneme e-postasıdır.</b></p><p>Web sitesinden yeni teklif talebi geldiğinde bildirimler bu adrese gönderilecek.</p><p style="color:#585b63;font-size:13px">Deneme zamanı: ${esc(zaman)} · Gönderen kullanıcı: ${esc(tekSatir(kim, 80))}<br>Müşteri bilgisi içermez.</p></div>`,
    }), new Promise((_, no) => setTimeout(() => no(new Error('zaman aşımı (12 sn)')), 12000))]);
    return { durum: 'gonderildi', ...ozet, baglanti_ms: baglanti, kabul: (r.accepted || []).map(String), red: (r.rejected || []).map(String), yanit: tekSatir(r.response, 160) };
  } catch (e) {
    return { durum: 'hata', ...ozet, hata: tekSatir(e?.message || e, 240), kod: tekSatir(e?.code || e?.responseCode, 40) };
  }
}
