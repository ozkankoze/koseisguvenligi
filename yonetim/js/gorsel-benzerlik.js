// Görsel benzerlik (yardımcı bilgi): tarayıcıda, ücretsiz ve yerel. Talepteki ürün görseli ile katalog görselleri
// renk dağılımı (arka plan hariç) ve kaba şekil özeti (dHash) ile karşılaştırılır.
// Bu skor hiçbir zaman teknik uyumluluk kararı vermez; yalnızca adayları gözden geçirirken ipucudur.
const N = 32;
const onbellek = new Map();

function ozellikCikar(src) {
  const w = src.naturalWidth || src.width, h = src.naturalHeight || src.height;
  if (!w || !h) return null;
  const c = document.createElement('canvas'); c.width = N; c.height = N;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, N, N);
  const s = Math.min(N / w, N / h);
  x.drawImage(src, (N - w * s) / 2, (N - h * s) / 2, w * s, h * s);
  const d = x.getImageData(0, 0, N, N).data;
  const hist = new Float32Array(26); let on = 0;
  const gri = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const r = d[i * 4] / 255, g = d[i * 4 + 1] / 255, b = d[i * 4 + 2] / 255;
    gri[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx ? (mx - mn) / mx : 0;
    if (mn > 0.9 && sat < 0.08) continue; // beyaz / açık arka plan
    on++;
    if (sat < 0.2) { hist[24 + (mx > 0.5 ? 1 : 0)]++; continue; } // gri tonlar: koyu / açık
    let hue = 0;
    if (mx === r) hue = ((g - b) / (mx - mn)) % 6; else if (mx === g) hue = (b - r) / (mx - mn) + 2; else hue = (r - g) / (mx - mn) + 4;
    hue = (hue * 60 + 360) % 360;
    hist[Math.floor(hue / 15) % 24]++;
  }
  if (on) for (let i = 0; i < hist.length; i++) hist[i] /= on;
  // dHash 9x8
  const bit = [];
  for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) {
    const p = (X, Y) => gri[Math.min(N - 1, Math.floor(Y * N / 8)) * N + Math.min(N - 1, Math.floor(X * N / 9))];
    bit.push(p(xx, yy) > p(xx + 1, yy) ? 1 : 0);
  }
  return { hist, bit, doluluk: on / (N * N) };
}

export function benzerlik(a, b) {
  if (!a || !b) return null;
  let kes = 0; for (let i = 0; i < a.hist.length; i++) kes += Math.min(a.hist[i], b.hist[i]);
  let ayni = 0; for (let i = 0; i < 64; i++) if (a.bit[i] === b.bit[i]) ayni++;
  return Math.round(100 * (0.65 * kes + 0.35 * (ayni / 64)));
}

export function canvasOzellik(canvas) { try { return ozellikCikar(canvas); } catch { return null; } }

export async function gorselOzellik(url) {
  if (!url) return null;
  if (onbellek.has(url)) return onbellek.get(url);
  const p = (async () => {
    try {
      const img = new Image(); img.decoding = 'async'; img.src = url; await img.decode();
      return ozellikCikar(img);
    } catch { return null; }
  })();
  onbellek.set(url, p);
  return p;
}
