// Tarayıcıda MP4 denetimi, kapak üretimi ve dosyanın doğrudan video deposuna yüklenmesi. Video hiçbir zaman panel sunucusundan geçmez.
import { MAKS_MB } from './video-ortak.js';

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const latin = b => { let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return s; };

// Üst düzey MP4 kutuları okunur: biçim, codec ve "moov" kutusunun yeri (başta değilse video geç açılır)
export async function mp4Oku(dosya) {
  if (dosya.size > MAKS_MB * 1024 * 1024) throw new Error(`Dosya ${Math.round(dosya.size / 1048576)} MB. En çok ${MAKS_MB} MB yüklenebilir; daha uzun videolar için YouTube kullanın.`);
  let p = 0, ftyp = false, moov = null, mdat = false, hizli = false;
  for (let i = 0; i < 200 && p + 8 <= dosya.size; i++) {
    const v = new DataView(await dosya.slice(p, p + 16).arrayBuffer()); let n = v.getUint32(0); const t = latin(v.buffer.slice(4, 8));
    if (n === 1 && v.byteLength >= 16) n = Number(v.getBigUint64(8)); if (n === 0) n = dosya.size - p; if (n < 8) break;
    if (t === 'ftyp') ftyp = true; if (t === 'mdat') mdat = true;
    if (t === 'moov') { hizli = !mdat; if (n < 50e6) moov = latin(await dosya.slice(p, p + n).arrayBuffer()); }
    p += n;
  }
  if (!ftyp || !moov) throw new Error('Dosya geçerli bir MP4 değil.');
  if (!/avc[13]/.test(moov)) throw new Error('Video H.264 biçiminde değil; bazı tarayıcılarda oynamaz. H.264 MP4 olarak dışa aktarın.');
  const url = URL.createObjectURL(dosya);
  const b = await new Promise((res, rej) => { const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.onloadedmetadata = () => res({ sure: Math.round(v.duration * 100) / 100, genislik: v.videoWidth, yukseklik: v.videoHeight }); v.onerror = () => rej(new Error('Video bu tarayıcıda açılamadı.')); v.src = url; });
  if (!Number.isFinite(b.sure)) throw new Error('Video süresi okunamadı.');
  if (b.yukseklik > b.genislik) throw new Error('Dikey videolar desteklenmiyor; yatay (16:9) sürümü seçin.');
  return { ...b, url, ses: /mp4a/.test(moov), hizli };
}
export const dosyaOzeti = async dosya => hex(await crypto.subtle.digest('SHA-256', await dosya.arrayBuffer()));
export function depoyaYukle({ url, headers }, dosya, ilerleme) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest(); x.open('PUT', url); for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = e => e.lengthComputable && ilerleme(Math.round(e.loaded / e.total * 100));
    x.onload = () => x.status >= 200 && x.status < 300 ? res() : rej(new Error(`Video deposu yüklemeyi reddetti (${x.status}).`));
    x.onerror = () => rej(new Error('Video deposuna bağlanılamadı. İnternet bağlantınızı ve deponun CORS ayarını kontrol edin.')); x.send(dosya);
  });
}

// Görsel veya video karesinden 16:9 kapaklar. Safari WebP üretemediğinde JPEG kullanılır.
async function ciz(kaynak, w, h, en, tur, kalite) {
  const boy = Math.round(en * 9 / 16), c = document.createElement('canvas'); c.width = en; c.height = boy;
  const o = Math.max(en / w, boy / h), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, en, boy); x.imageSmoothingQuality = 'high'; x.drawImage(kaynak, (en - w * o) / 2, (boy - h * o) / 2, w * o, h * o);
  let u = c.toDataURL(tur, kalite); if (!u.startsWith('data:' + tur)) u = c.toDataURL('image/jpeg', kalite); return u;
}
async function kapaklar(k, w, h) { return { kapak: await ciz(k, w, h, 1280, 'image/webp', .82), kapak_kucuk: await ciz(k, w, h, 640, 'image/webp', .8), kapak_paylasim: await ciz(k, w, h, 1280, 'image/jpeg', .84) }; }
export async function kapakGorselden(dosya) {
  if (!/^image\/(jpeg|png|webp)$/.test(dosya.type)) throw new Error('JPEG, PNG veya WebP bir görsel seçin.');
  const b = await createImageBitmap(dosya).catch(() => { throw new Error('Görsel açılamadı.'); });
  if (b.width < 1200) throw new Error(`Görsel ${b.width} piksel genişliğinde. En az 1200 piksel (önerilen 1280×720) olmalı.`);
  return kapaklar(b, b.width, b.height);
}
export async function kapakKareden(video) {
  if (video.readyState < 2) throw new Error('Önce videoyu istediğiniz kareye getirin.');
  try { return await kapaklar(video, video.videoWidth, video.videoHeight); } catch { throw new Error('Kare alınamadı. Kapağı görsel olarak yükleyin.'); }
}
