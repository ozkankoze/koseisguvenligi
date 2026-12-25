// Teklif hesaplama modülü — tarayıcı ve sunucu aynı dosyayı kullanır.
// Para hesapları kayan nokta ile değil, tam sayı (BigInt) ile yapılır:
//   birim fiyat: 4 ondalık, adet: 2 ondalık, iskonto ve KDV oranı: 2 ondalık, sonuç: kuruş/sent.

export const PARA_BIRIMLERI = ['TRY', 'USD', 'EUR'];
export const PARA_SEMBOL = { TRY: '₺', USD: '$', EUR: '€' };
export const PARA_AD = { TRY: 'TL', USD: 'USD', EUR: 'EUR' };

// "7,50" / "7.50" / 7.5 / "1.234,56" -> ölçeklenmiş tam sayı (BigInt). Geçersizse null.
export function olcekli(deger, ondalik) {
  if (deger === null || deger === undefined || deger === '') return null;
  let s = String(deger).trim().replace(/\s/g, '');
  if (typeof deger !== 'number') {
    if (s.includes(',') && s.includes('.')) {
      // 1.234,56 (TR) veya 1,234.56 (EN): son ayırıcı ondalıktır
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
      else s = s.replace(/,/g, '');
    } else s = s.replace(',', '.');
  } else s = deger.toFixed(ondalik + 2);
  const m = /^(-)?(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const tam = BigInt(m[2]);
  const frac = (m[3] || '');
  const kes = frac.slice(0, ondalik).padEnd(ondalik, '0');
  let v = tam * 10n ** BigInt(ondalik) + BigInt(kes || '0');
  // fazla basamak varsa yuvarla (yarım yukarı)
  if (frac.length > ondalik && Number(frac[ondalik]) >= 5) v += 1n;
  return m[1] ? -v : v;
}

// a / b, yarım yukarı yuvarlama (pozitif ve negatif için simetrik)
function bol(a, b) {
  const neg = (a < 0n) !== (b < 0n);
  const A = a < 0n ? -a : a, B = b < 0n ? -b : b;
  let q = A / B; const r = A % B;
  if (r * 2n >= B) q += 1n;
  return neg ? -q : q;
}

const S4 = 10000n, S2 = 100n;

/**
 * @param {{qty, unit_price, discount_pct}[]} kalemler
 * @param {{vat_rate, vat_mode:'haric'|'dahil', discount_pct, dealer_discount_pct?, shipping_cost?}} teklif
 * Sıra: satır iskontoları → genel iskonto → bayi / tedarikçi indirimi → nakliye ücreti eklenir → KDV.
 * Nakliye ücreti fiyatlarla aynı KDV durumunda (hariç / dahil) girilir.
 * Dönen tüm tutarlar kuruş (sent) cinsinden Number'dır.
 */
export function hesapla(kalemler, teklif = {}) {
  const kdvBp = olcekli(teklif.vat_rate ?? 20, 2) ?? 0n;       // %20 -> 2000
  const genelBp = olcekli(teklif.discount_pct ?? 0, 2) ?? 0n;
  const satirlar = [];
  let brut = 0n, adet100 = 0n;
  for (const k of kalemler) {
    const q = olcekli(k.qty, 2) ?? 0n;           // adet x100
    const p = olcekli(k.unit_price, 4) ?? 0n;    // fiyat x10000
    const d = olcekli(k.discount_pct ?? 0, 2) ?? 0n;
    // kuruş = q/100 * p/10000 * (10000-d)/10000 * 100
    const ham = bol(q * p, 10000n);                       // iskontosuz, kuruş
    const tutar = bol(q * p * (10000n - d), 100000000n);   // iskontolu, kuruş
    satirlar.push({ brut: Number(ham), iskonto: Number(ham - tutar), tutar: Number(tutar) });
    brut += tutar; adet100 += q;
  }
  const genelIskonto = bol(brut * genelBp, 10000n);
  const bayiBp = olcekli(teklif.dealer_discount_pct ?? 0, 2) ?? 0n;
  const bayiIskonto = bol((brut - genelIskonto) * bayiBp, 10000n);
  const nakliye = olcekli(teklif.shipping_cost ?? 0, 2) ?? 0n;   // kuruş
  const net = brut - genelIskonto - bayiIskonto + nakliye;
  let matrah, kdv, toplam;
  if (teklif.vat_mode === 'dahil') {
    toplam = net;
    matrah = bol(net * 10000n, 10000n + kdvBp);
    kdv = toplam - matrah;
  } else {
    matrah = net;
    kdv = bol(net * kdvBp, 10000n);
    toplam = matrah + kdv;
  }
  const satirIskonto = satirlar.reduce((s, x) => s + x.iskonto, 0);
  return {
    satirlar,
    kalem: kalemler.length,
    adet: Number(adet100) / 100,
    satirToplam: Number(brut),       // satır iskontoları düşülmüş toplam
    satirIskonto,
    genelIskonto: Number(genelIskonto),
    bayiIskonto: Number(bayiIskonto),
    nakliye: Number(nakliye),
    matrah: Number(matrah),          // KDV hariç ara toplam
    kdv: Number(kdv),
    toplam: Number(toplam),          // genel toplam (KDV dahil)
    kdvOrani: Number(kdvBp) / 100,
  };
}

export function paraYaz(kurus, para = 'TRY') {
  const n = (Number(kurus) || 0) / 100;
  const s = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
  return para === 'TRY' ? `${s} TL` : `${s} ${PARA_AD[para] || para}`;
}

export function fiyatYaz(deger, para = 'TRY') {
  const v = olcekli(deger, 4);
  if (v === null) return '';
  const n = Number(v) / 10000;
  const dec = Math.round(n * 100) === n * 100 ? 2 : 4;
  const s = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: dec }).format(n);
  return para === 'TRY' ? `${s} TL` : `${s} ${PARA_AD[para] || para}`;
}

export const DURUMLAR = [
  ['taslak', 'Taslak'],
  ['iletildi', 'Müşteriye iletildi'],
  ['degerlendirmede', 'Değerlendirmede'],
  ['revizyon', 'Revizyon istendi'],
  ['onaylandi', 'Onaylandı'],
  ['reddedildi', 'Reddedildi'],
  ['suresi_doldu', 'Süresi doldu'],
];
export const DURUM_AD = Object.fromEntries(DURUMLAR);
export const ACIK_DURUMLAR = ['iletildi', 'degerlendirmede', 'revizyon'];

// Stok durumu teklif özelinde teyit edilir; gerçek stok verisi olmadığından varsayılan "teyit edilecek".
export const STOK = [
  ['teyit', 'Teyit edilecek'],
  ['stokta', 'Stokta (teyitli)'],
  ['kismi', 'Kısmi stok (teyitli)'],
  ['siparis', 'Tedarik süreli'],
];
export const STOK_KODLARI = STOK.map(s => s[0]);
export const STOK_AD = Object.fromEntries(STOK);
export const STOK_TEYITLI = ['stokta', 'kismi'];
// PDF'te müşteriye görünen metin
export const STOK_PDF = { teyit: 'Sipariş onayında teyit edilir', stokta: 'Stokta', kismi: 'Kısmi stok', siparis: 'Tedarik süreli' };

// Fiyatı girilmemiş ya da 0 olan kalemler: bu kalemlerle teklif PDF'i oluşturulmaz, teklif müşteriye iletilmiş sayılamaz.
export function fiyatsizKalemler(items) {
  return (items || []).filter(i => { const v = olcekli(i.unit_price, 4); return v === null || v <= 0n; });
}
