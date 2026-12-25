// Teknik sözlük: Türkçe / İngilizce eş anlamlılar, ürün aileleri ve özellik değerleri.
// Hem katalog ürünlerinin hem müşteri taleplerinin özellikleri aynı sözlükle çıkarılır.

export const norm = s => String(s || '')
  .replace(/[“”„″]/g, '"').replace(/[‘’′]/g, "'").replace(/[‐‑‒–—―−]/g, '-').replace(/×/g, ' x ')
  .toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ø|⌀/g, ' cap ').replace(/≤/g, ' <= ').replace(/≥/g, ' >= ').replace(/\s+/g, ' ').trim();

// Ürün aileleri. "kat": katalog kategorisi; "re": talepte aileyi gösteren ifadeler (güçlü → zayıf).
export const AILELER = {
  asma: { ad: 'Emniyet asma kilidi', kat: 'Emniyet Asma Kilitler',
    tr: ['emniyet asma kilidi', 'asma kilit', 'eked asma kilit', 'loto asma kilit', 'kisisel kilit', 'emniyet kilidi', 'güvenlik kilidi'],
    en: ['safety padlock', 'lockout padlock', 'loto padlock', 'padlock'],
    re: [/(emniyet |eked |loto |guvenlik |kisisel )?asma ?kili[td]|padlock|emniyet kilidi|kisisel kilit|guvenlik kilidi|loto kilidi|safety lock\b/] },
  salter: { ad: 'Şalter / sigorta kilidi', kat: 'Şalter ve Sigorta Kilitleri',
    tr: ['şalter kilidi', 'sigorta kilidi', 'devre kesici kilidi', 'minyatür şalter kilitleme', 'otomat kilidi'],
    en: ['circuit breaker lockout', 'mcb lockout', 'mccb lockout', 'breaker lock'],
    re: [/salter|sarter|sigorta|devre kesici|breaker|\bmcb\b|\bmccb\b|\bmcbb\b|otomat|kacak akim|izolator|\btblo\b|\bpos\b|\bpis\b|\bpow\b|pin ?(out|in)|buton|push ?button|acil stop|e-?stop|duvar anahtari|wall switch|pendant|kumanda/] },
  vana: { ad: 'Vana kilidi', kat: 'Vana Kilitleme',
    tr: ['vana kilidi', 'vana kilitleme', 'küresel vana kilidi', 'kelebek vana kilidi', 'sürgülü vana kilidi'],
    en: ['valve lockout', 'ball valve lockout', 'butterfly valve lockout', 'gate valve lockout'],
    re: [/vana|valve|\bdn ?\d|flans|flange/] },
  hasp: { ad: 'Çoklandırıcı (hasp)', kat: 'Çoklandırıcılar (Hasp)',
    tr: ['çoklandırıcı', 'çoklayıcı', 'kilit çoklayıcı', 'grup kilitleme makası', 'makas kilit'],
    en: ['lockout hasp', 'hasp', 'safety hasp', 'non-conductive hasp', 'dielectric hasp'],
    re: [/coklandir|coklayici|coklu kilit (aparat|makas)|\bhasp\b|makas(li)? kilit/] },
  fis: { ad: 'Fiş / pnömatik kilidi', kat: 'Fiş ve Pnömatik Kilitleme',
    tr: ['fiş kilidi', 'elektrik fişi kilidi', 'fiş kilitleme kutusu', 'pnömatik kilit', 'priz kilidi'],
    en: ['plug lockout', 'electrical plug lockout', 'pneumatic lockout', 'quick coupler lockout'],
    re: [/\bfis\b|fisi|fis kili|plug|pnomatik|pneumatic|hava baglanti|quick ?coupl|priz|socket|varil|drum|gaz tupu|tup vana|glad ?hand|guc kablosu|power cord/] },
  kablo: { ad: 'Kablolu kilitleme', kat: 'Kablo Kilitleme',
    tr: ['kablolu kilit', 'kablo kilitleme', 'kablolu kilitleme ekipmanı', 'çelik kablolu kilit'],
    en: ['cable lockout', 'adjustable cable lockout', 'cable lock'],
    re: [/kablo(lu)? kilit|kablolu kilitleme|cable lock/] },
  istasyon: { ad: 'EKED istasyonu', kat: 'EKED İstasyonları',
    tr: ['eked istasyonu', 'loto istasyonu', 'kilit istasyonu', 'kilit panosu', 'gölge pano', 'anahtar yönetim panosu', 'kilit dolabı'],
    en: ['lockout station', 'loto station', 'padlock station', 'key cabinet', 'shadow board'],
    re: [/istasyon|station|kilit panosu|eked panosu|loto panosu|golge pano|shadow board|kilit (dolabi|askisi)|anahtar (yonetim|dolabi|panosu)|key (cabinet|management)/] },
  set: { ad: 'Hazır EKED seti', kat: 'EKED / LOTO Setleri',
    tr: ['eked seti', 'loto seti', 'kilitleme seti', 'loto kiti'],
    en: ['lockout kit', 'loto kit', 'lockout set'],
    re: [/(eked|loto|kilitleme|elektrik(sel)?|mekanik(sel)?|vana|pnomatik|kisisel|grup) (seti|kiti)|lockout (kit|set)|loto (kit|set)|\d+ parca/] },
  kutu: { ad: 'Grup kilitleme kutusu / çanta', kat: 'Grup Kilitleme Kutuları ve Çantalar',
    tr: ['grup kilitleme kutusu', 'eked çantası', 'loto çantası', 'bel çantası', 'kilit kutusu'],
    en: ['group lock box', 'lockout box', 'lockout bag', 'loto pouch'],
    re: [/grup (kilit(leme)? )?kutu|kilit(leme)? kutu|lock ?box|canta|pouch|\bbag\b/] },
  etiket: { ad: 'Uyarı etiketi', kat: 'EKED Uyarı Etiketleri',
    tr: ['eked uyarı etiketi', 'kilitleme etiketi', 'askılı uyarı etiketi', 'iskele etiketi'],
    en: ['lockout tag', 'danger tag', 'scaffold tag'],
    re: [/etiket|\btag\b|uyari kart|levha/] },
};
export const AILE_KODLARI = Object.keys(AILELER);

// Kategori adından aile
export const kategoriAilesi = kat => Object.entries(AILELER).find(([, a]) => a.kat === kat)?.[0] || null;

// Değer sözlükleri: [değer, görünen ad, düzenli ifade, TR eş anlamlılar, EN eş anlamlılar]
export const PIN = [
  ['POS', 'POS – pimleri dışa dönük (Pin Out Standard)', /\bpos\b|pin ?out ?standard|pimleri? (disa|dis taraf|disari)(ya)? (donuk|bakan|acik)/, ['pimleri dışa dönük', 'POS tip'], ['pin out standard']],
  ['PIS', 'PIS – pimleri içe dönük (Pin In Standard)', /\bpis\b|pin ?in ?standard|pimleri? (ice|ic taraf|iceri)(ye)? (donuk|bakan)/, ['pimleri içe dönük', 'PIS tip'], ['pin in standard']],
  ['POW', 'POW – geniş pimli (Pin Out Wide)', /\bpow\b|pin ?out ?wide|genis pim/, ['geniş pimli', 'POW tip'], ['pin out wide']],
  ['TBLO', 'TBLO – bağlantı çubuğu (Tie Bar)', /\btblo\b|tie ?bar|baglanti cubug/, ['bağlantı çubuklu'], ['tie bar lockout']],
];
export const SALTER_SINIF = [
  ['mcb', 'Minyatür devre kesici (MCB)', /\bmcb\b|minyatur|mini salter|mini devre|otomat sigorta|\biso\/din\b|din ray/, ['minyatür şalter', 'otomat', 'mini şalter'], ['miniature circuit breaker']],
  ['mccb', 'Kompakt / kalıplanmış kasa şalter (MCCB)', /\bmccb\b|\bmcbb\b|kompakt (salter|devre)|kaliplanmis kasa|molded case|buyuk (boy )?(salter|devre kesici|sigorta)|480 ?(\/|-) ?600 ?v|yuksek akim/, ['kompakt şalter', 'büyük şalter'], ['molded case circuit breaker']],
  ['buton', 'Buton / acil stop / döner şalter kapağı', /buton|push ?button|acil stop|emergency stop|e-?stop|doner salter|kontrol paneli/, ['buton kapağı', 'acil stop kilidi'], ['push button lockout', 'emergency stop cover']],
  ['priz', 'Priz / duvar anahtarı', /duvar anahtari|wall switch|priz|socket|outlet|anahtar koruma/, ['priz kilidi', 'duvar anahtarı kilidi'], ['wall switch lockout']],
  ['sigorta', 'Sigorta (fuse) / termik', /sigorta (kutusu|yuvasi|kilitleme ekipmani)|\bfuse\b|termik/, ['sigorta kilidi'], ['fuse lockout']],
  ['kumanda', 'Vinç / pendant kumanda', /pendant|vinc kumanda|kumanda (koruma|kilif)/, ['kumanda kılıfı'], ['crane pendant lockout']],
  ['ozel', 'Diğer (akü, transfer şalteri, motor koruma)', /aku izolator|transfer salteri|motor koruma/, [], []],
];
export const VANA_TIPI = [
  ['kuresel', 'Küresel vana', /kuresel|ball ?valve|\bball\b|ceyrek tur/, ['küresel vana'], ['ball valve']],
  ['kelebek', 'Kelebek vana', /kelebek|butterfly/, ['kelebek vana'], ['butterfly valve']],
  ['surgulu', 'Sürgülü / volanlı vana', /surgulu|gate ?valve|volan|handwheel|simit/, ['sürgülü vana', 'volanlı vana'], ['gate valve', 'handwheel valve']],
  ['tapa', 'Tapa vana', /tapa vana|plug valve/, ['tapa vana'], ['plug valve']],
  ['flans', 'Kör flanş', /kor flans|blind flange|flansli boru/, ['kör flanş'], ['blind flange']],
  ['tup', 'Gaz tüpü vanası', /gaz tupu|tup vana|cylinder valve/, ['tüp vanası'], ['gas cylinder valve']],
  ['universal', 'Universal (çok tipli)', /universal|evrensel|cok amacli/, ['universal vana kilidi'], ['universal valve lockout']],
];
export const FIS_TIPI = [
  ['elektrik', 'Elektrik fişi', /elektrik(li)? fis|\bfis(i|ler)?\b|electrical plug|\bplug\b(?! valve)|kanal fis|bs ?4343|\bcee\b/, ['elektrik fişi kilidi', 'fiş kilitleme kutusu'], ['electrical plug lockout']],
  ['pnomatik', 'Pnömatik / hava bağlantısı', /pnomatik|pneumatic|hava (baglanti|hortum|fren)|quick ?coupl|hizli baglanti|glad ?hand/, ['pnömatik kilit'], ['pneumatic lockout']],
  ['priz', 'Priz', /\bpriz|socket|outlet/, ['priz kapağı'], ['socket cover']],
  ['tup', 'Gaz tüpü', /gaz tupu|tup vana|cylinder/, ['tüp kilidi'], ['gas cylinder lockout']],
  ['varil', 'Varil', /varil|drum|barrel/, ['varil kilidi'], ['drum lockout']],
  ['kablo', 'Güç kablosu', /guc kablosu|power cord/, ['kablo kilidi'], ['power cord lockout']],
];
export const ANAHTAR = [
  ['KD', 'Farklı anahtarlı (KD)', /\bkd\b|keyed differ|farkli anahtar|her (kilidin|biri) (anahtari )?farkli|anahtarlari farkli/, ['farklı anahtarlı'], ['keyed different']],
  ['KA', 'Aynı anahtarlı (KA)', /\bka\b|keyed alike|ayni anahtar/, ['aynı anahtarlı'], ['keyed alike']],
  ['MK', 'Master anahtarlı (MK)', /\bmk\b|master ?key|master anahtar|\bkamk\b/, ['master anahtarlı'], ['master keyed']],
];
export const RENK = [
  ['kirmizi', 'Kırmızı', /kirmizi|\bred\b/, 'RED'], ['sari', 'Sarı', /\bsari\b|yellow|\bylw\b/, 'YLW'], ['mavi', 'Mavi', /\bmavi\b|\bblue\b/, 'BLUE'],
  ['yesil', 'Yeşil', /yesil|green|\bgrn\b/, 'GRN'], ['siyah', 'Siyah', /siyah|black|\bblk\b/, 'BLK'], ['beyaz', 'Beyaz', /beyaz|white/, 'WHITE'],
  ['turuncu', 'Turuncu', /turuncu|orange|\borj\b/, 'ORJ'], ['mor', 'Mor', /\bmor\b|purple|\bprp\b/, 'PRP'], ['seffaf', 'Şeffaf', /seffaf|transparent|clear/, null],
  ['gumus', 'Gümüş', /gumus|silver/, null],
];
export const MALZEME = [
  ['paslanmaz', 'Paslanmaz çelik', /paslanmaz|stainless|inox|\b304\b|\bss\b/],
  ['aluminyum', 'Alüminyum', /aluminyum|alumin|aluminium/],
  ['celik', 'Çelik', /celik|steel/],
  ['cinko', 'Çinko alaşım', /cinko|zinc/],
  ['pirinc', 'Pirinç', /pirinc|brass/],
  ['naylon', 'Naylon (PA)', /naylon|nylon|\bpa ?66\b|\bpa\b|poliamid|dupont/],
  ['pp', 'Polipropilen (PP)', /polipropilen|\bpp\b/],
  ['abs', 'ABS', /\babs\b/],
  ['pc', 'Polikarbonat (PC)', /polikarbonat|\bpc\b/],
  ['plastik', 'Plastik', /plastik|plastic|polimer|termoplastik|muhendislik plastigi/],
  ['kumas', 'Kumaş / polyester', /kumas|polyester|fabric/],
  ['akrilik', 'Akrilik', /akrilik|acrylic/],
  ['pvc', 'PVC', /\bpvc\b|vinil|vinyl/],
  ['dekota', 'Dekota', /dekota/],
];
export const ILETKEN_DEGIL = /iletken olmayan|iletken degil|non[- ]?conductive|dielektrik|dielectric|yalitkan|yalitimli|insulated|elektrik(sel)? yalitim/;

// Genel kelimeler: tek başına uyumluluk göstermez (eşleşme puanında yok sayılır)
export const GENEL = new Set(('kilit kilidi kilitleme kilitlemesi kilitli ekipman ekipmani ekipmanlari aparat aparati cihaz cihazi urun urunu ' +
  'emniyet guvenlik eked loto lockout tagout safety tip tipi model seri serisi adet ve ile icin uygun uyumlu arasi arasinda olan ' +
  'standart ozel genis kucuk buyuk boy orta tek cift cok the and for with of device ayarlanabilir').split(' '));

// İnç → DN (nominal çap) tablosu
const INC_DN = [[0.25, 8], [0.375, 10], [0.5, 15], [0.75, 20], [1, 25], [1.25, 32], [1.5, 40], [2, 50], [2.5, 65], [3, 80], [4, 100], [5, 125], [6, 150], [8, 200], [10, 250], [12, 300]];
export function incDN(inc) {
  let best = null;
  for (const [i, d] of INC_DN) if (!best || Math.abs(i - inc) < Math.abs(best[0] - inc)) best = [i, d];
  return best && Math.abs(best[0] - inc) <= Math.max(0.13, inc * 0.12) ? best[1] : Math.round(inc * 25);
}

// ---- Yazım hatası düzeltme (ücretsiz, sözlüğe dayalı): "çoklandırcı", "asma klit", "kelbek vana", "padlok"
// Sözlükte olmayan kelime, sektör sözlüğündeki tek bir kelimeye 1 (uzun kelimede 2) harf uzaklığındaysa düzeltilir.
const SOZLUK = new Set(('kilit kilidi kilitleme kilitli asma emniyet salter sigorta otomat minyatur kompakt devre kesici vana kuresel kelebek ' +
  'surgulu volan flans coklandirici coklayici coklandirma kelepce kelepceli kablo kablolu istasyon istasyonu panosu etiket etiketi pnomatik ' +
  'baglanti hortum fis fisi priz buton butonu acil stop kapak kapagi naylon plastik celik paslanmaz aluminyum pirinc kirmizi sari mavi yesil ' +
  'siyah beyaz turuncu mor seffaf anahtar anahtarli farkli ayni master dielektrik iletken olmayan kutu kutusu canta cantasi seti kiti grup ' +
  'kisisel universal evrensel pimleri pimli disa ice donuk genis tetik kollu kolu sap sapli cene ceneli yuksek yukseklik boy buyuk kucuk orta ' +
  'kilitlenebilir ayarlanabilir sikistirmali vidali tornavida duvar monte tasinabilir manyetik gaz tupu silindir vinc kumanda dugme anahtari ' +
  'padlock lockout tagout hasp shackle breaker circuit miniature valve ball butterfly gate plug cable station board kit box nylon steel stainless ' +
  'aluminum aluminium keyed different alike master insulated nonconductive dielectric universal adjustable portable pneumatic emergency button ' +
  'switch cover handle jaw wide standard pneumatic cylinder gas red yellow blue green black white orange purple transparent ' +
  'elektrik elektriksel mekanik hidrolik endustriyel ekipman ekipmani cihaz cihazi aparat aparati kutusu boru borusu hava buhar makine makina ' +
  'pano panosu uyari tehlike model kodu adet renk renkli govde govdeli tipi teknik detay olcu capi uzunluk genislik kapasite kapasiteli ' +
  'uyumlu uygun tutucu askı aski tabela levha etiketleme isaretleme lockout tagout electrical mechanical safety industrial device').split(/\s+/));
const SOZLUK_LIST = [...SOZLUK];
function uzaklik(a, b, sinir) {
  if (Math.abs(a.length - b.length) > sinir) return sinir + 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let enAz = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      enAz = Math.min(enAz, d[i][j]);
    }
    if (enAz > sinir) return sinir + 1;
  }
  return d[a.length][b.length];
}
const duzeltCache = new Map();
export function kelimeDuzelt(w) {
  if (w.length < 4 || SOZLUK.has(w) || /\d/.test(w)) return w;
  if (duzeltCache.has(w)) return duzeltCache.get(w);
  // Türkçe çekim ekleri: sözlük kelimesiyle başlayan kelime (kablosu, vanası, kilitleri) yazım hatası değildir
  if (SOZLUK_LIST.some(s => s.length >= 4 && (w.startsWith(s) || s.startsWith(w)))) { duzeltCache.set(w, w); return w; }
  const sinir = w.length >= 8 ? 2 : 1;
  let en = null, enD = sinir + 1, cok = false;
  for (const s of SOZLUK_LIST) {
    if (s.length < 4 || s[0] !== w[0]) continue; // yazım hatalarında ilk harf genellikle doğrudur
    const dd = uzaklik(w, s, sinir);
    if (dd < enD) { enD = dd; en = s; cok = false; } else if (dd === enD && dd <= sinir) cok = true;
  }
  const r = en && enD <= sinir && !cok ? en : w;
  duzeltCache.set(w, r);
  return r;
}
// norm() sonrası metin üzerinde çalışır; düzeltilen kelimeleri de döndürür
export function yazimDuzelt(n) {
  const duzeltilen = [];
  const out = n.replace(/[a-z]{4,}/g, w => { const d = kelimeDuzelt(w); if (d !== w) duzeltilen.push([w, d]); return d; });
  return { metin: out, duzeltilen };
}
