// Onaylanan videoyu siteye işleyen GitHub Actions iş akışını başlatır (.github/workflows/video-yayin.yml).
// Anahtar yalnızca iş akışı başlatabilir; içerik göndermez. İş akışı yayındaki kayıtları /api/videolar/ adresinden okur.
const ADRES = 'https://api.github.com/repos/ozkankoze/koseisguvenligi/actions/workflows/video-yayin.yml/dispatches';
export function otomatikMi(env = process.env) {
  const vercelde = env.VERCEL === '1' || !!env.VERCEL_ENV;
  return !!env.VIDEO_GITHUB_TOKEN && (!vercelde || env.VERCEL_ENV === 'production'); // önizleme dağıtımı canlı siteyi hiçbir koşulda güncelleyemez
}
export async function siteyiGuncelle() {
  if (!otomatikMi()) return { durum: 'kapali', mesaj: 'Otomatik site güncellemesi tanımlı değil. GitHub → Actions → "Video yayını" iş akışını elle çalıştırın.' };
  try {
    const r = await fetch(ADRES, { method: 'POST', signal: AbortSignal.timeout(15000), body: JSON.stringify({ ref: 'main' }),
      headers: { authorization: `Bearer ${process.env.VIDEO_GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'kose-yonetim', 'x-github-api-version': '2022-11-28' } });
    if (r.status === 204 || r.status === 200) return { durum: 'basladi', mesaj: 'Site güncellemesi başlatıldı. Sayfalar birkaç dakika içinde yenilenir.' };
    console.error('[video yayını] GitHub', r.status);
    return { durum: 'hata', mesaj: `Kayıt yayına alındı ama site güncellemesi başlatılamadı (GitHub ${r.status}). "Siteyi güncelle" ile yeniden deneyin.` };
  } catch { return { durum: 'hata', mesaj: 'Kayıt yayına alındı ama GitHub’a ulaşılamadı. "Siteyi güncelle" ile yeniden deneyin.' }; }
}
