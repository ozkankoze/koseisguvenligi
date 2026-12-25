// Müşteri hitabı — teklif PDF'i, WhatsApp ve e-posta metinlerinde aynı kural kullanılır.
//   "Yusuf Kaya" (otomatik)      → "Merhaba Yusuf Bey,"
//   "Gül ÜREMİŞ" (otomatik)      → "Merhaba Gül Hanım,"
//   "Yusuf Bey" (kayıtta hitap)  → "Merhaba Yusuf Bey,"   (tekrar "Bey" eklenmez)
//   adı belirsiz (Deniz, Umut…) / listede yok → tahmin yürütülmez: "Merhaba Deniz Aksoy,"
//   yetkili adı yok / kişi adı değil (Satın Alma vb.) → "Merhabalar,"
// Müşteri kaydındaki seçim: otomatik | bey | hanim | hitapsiz
// Tarayıcıda ve sunucuda (Node) aynı modül çalışır; bağımlılığı yoktur.

export const HITAP_SECENEK = [
  ['otomatik', 'Otomatik'],
  ['bey', 'Bey'],
  ['hanim', 'Hanım'],
  ['hitapsiz', 'Hitapsız'],
];
export const HITAP_KODLARI = HITAP_SECENEK.map(s => s[0]);

const kucuk = s => s.toLocaleLowerCase('tr');
const buyukBas = w => w.split('-').map(p => p ? p.charAt(0).toLocaleUpperCase('tr') + p.slice(1).toLocaleLowerCase('tr') : p).join('-');

// Yalnızca yaygın ve cinsiyeti açık adlar. Hem erkek hem kadın adı olarak kullanılanlar (Deniz, Umut, Özgür…)
// bilerek listede yok: otomatik modda bunlar için hitap tahmin edilmez.
const ERKEK = new Set(`abdullah abdulkadir abdurrahman adem adil adnan ahmet akın alaattin ali alp alparslan alper altan anıl arda arif
arslan aslan atakan atilla avni aydın aykut ayberk bahadır bahattin baki bahri barış batuhan battal bayram bekir berk berkay berkan
bilal birol bora bülent burak burhan cafer cahit celal cem cemal cemil cengiz cenk cevdet cihangir cüneyt dursun doğan doğukan
ebubekir ediz efe ekrem emin emir emrah emre emrullah enes engin enis enver erdal erdem erdinç eren ergün erhan erkan erol ersin
ertan ertuğrul ertan eyüp faruk fatih fehmi ferhat ferit fevzi fikret fuat furkan gökhan gürkan güven hakan halil haluk hamdi hamit
hamza harun hasan haşim hayati hayri hikmet hilmi hulusi hurşit hüseyin ibrahim ilhan ilker ilyas irfan ismail ismet izzet kaan
kadir kamil kemal kenan kerem kerim koray korkmaz kubilay kudret kutay levent mahir mahmut mazhar mehmet melih mesut metin mete
mithat muammer muhammed muhammet muharrem murat musa mustafa muzaffer mücahit mümin naci nadir nail namık nazım necati necdet
necmettin necip nedim nedret nevzat nihat nizam nuh numan nurettin nusret oğuz oğuzhan okan oktay onur orhan osman ozan ömer önder
özcan özkan polat rafet ramazan rasim rauf recep remzi reşat reşit rıza rıdvan rüstem sabri sadettin sadık sait salih sami samet
sedat selahattin selçuk selim semih serdar sertaç serhat serkan sinan soner süleyman şahin şakir şenol şevket şükrü taha tahir
talat tamer tan taner tarık tayfun tayyar tekin temel teoman tevfik timur tolga tuğrul tuna turan turgay turgut tülin? uğur ufuk
utku vahap vedat veli volkan yahya yakup yasin yaşar yavuz yener yiğit yılmaz yunus yusuf yücel yüksel? zeki ziya zübeyir
mert berkant berke cağan çağan çağrı caner cemre? cihat doruk eray erçin ercan erkut ersoy fırat gökay gökmen gürol hakkı halit harun ilhami kağan kayhan kerim koray kurtuluş mehmetcan muhammed necmi nurullah oktay orçun ozan rahmi rıfat saffet serdal sezgin şafak? şükrü taylan tunahan tuncay? turgut uğurcan umur ümit? vahit volkan yalçın yasir yücel zafer? alican alihan alperen arslan aybars aydın baran barış bahri berat batın bedirhan bilgehan burhan canberk cumali çetin davut demir efehan egemen ekin? emircan enes erdem eren ertunç faik ferdi gökalp göksel gürhan hidayet hüsnü ilkay? kemalettin kutlu levent mazlum melih mesut mücahit mustafa nazmi nejat oğulcan orkun recai rüştü sabahattin salim seyfi sezer? sinan suat şeref? tufan tunç uygar yağız yavuz yiğitcan zekeriya ilyas`
  .split(/\s+/).filter(w => w && !w.endsWith('?')));
const KADIN = new Set(`ayşe ayşegül ayşen aysel aysun ayten aynur aylin ayla aybike aybüke asiye arzu aslı aslıhan asuman azra
bahar banu başak belgin belgüzar belkıs berna berrin betül beyza bihter birgül binnur buket burcu bilgen büşra canan cansu ceren
cemile cennet damla demet derin didem dilan dilara dilek dilruba dudu duygu ebru ece eda elçin elif elvan emel emine esin esma esra
fadime fatma fatoş feride feyza fidan figen filiz funda füsun gamze gaye gizem gonca gökçen gülay gülbahar gülçin gülden gülen
gülhan gülizar gülnur gülsen gülseren gülsüm gülşen gülten gül gülümser günay? güler gülsün hacer hafize halime handan hande hanife
hatice havva hayriye hazal hediye helin hilal hülya ilayda ipek irem işıl jale kadriye kamile kevser kübra lale latife leman leyla
mehtap melek meliha melike melis melisa meltem merve meryem mine müge münevver mürüvvet nadide nagihan nazan nazlı nebahat necla
nesrin neslihan nevin nihal nilay nilgün nilüfer nimet nur nuran nuray nurdan nurten nurşen oya özden özlem özge pelin pembe
perihan pınar rabia rahime reyhan rukiye rümeysa sabahat sabiha saadet safiye saliha seda sedef selda selin selma selvi sema
semra serap serpil sevda sevgi sevil sevim sevinç seyhan sibel simge songül suna sultan sümeyye şaziye şebnem şenay şengül şerife
şeyma şule tuba tuğba tuğçe tülay tülin türkan ülfet ümran yasemin yeliz yeşim yıldız zahide zehra zeliha zerrin zeynep zübeyde zuhal
ece ezgi ceyda sena aslı pınar ilknur nesli neslihan nehir defne asya elif eylül ecrin zehra beren buse burçin cemre? damla dilay duru gülşah gülay gülben hilal ilkim irmak ışıl kader? lara melda mine naz nazlı nisa öykü pelin rana rengin seher sevgül sıla simay sinem şirin tuana tuğçe yağmur? zerrin ayşenur fatmanur gamze güler hülya meryem nurcan? özge reyhan saadet sevtap şermin tülin ülkü? yıldız zuhal ebru esin feride gülnur handan nalan oya özlem sibel songül tülay yasemin bahar berrak cansel dilara ebrar esma fadime hacer hande hatice havva hayriye kevser leyla melike merve müberra nermin nilay nurhan? perihan rukiye saliha selcan sevgi şebnem tuba`
  .split(/\s+/).filter(w => w && !w.endsWith('?')));

// Kişi adı olmayan, birim / görev bildiren yetkili alanları
const BIRIM_RE = /(satın\s*alma|satinalma|satın-alma|muhasebe|finans|yetkili|departman|birim|ekib|müdürlüğ|bölüm|sekreter|santral|resepsiyon|\bik\b|insan kaynakları|bilgi işlem|purchas|procurement|sales|team|dept|ofis|office)/i;
const ON_EK_RE = /^(sn\.?|sayın|sayin|bay|bayan|mr\.?|mrs\.?|ms\.?)\s+/i;
const SON_EK_RE = /\s+(bey|beyefendi|hanım|hanim|hanımefendi|hn\.?|b\.)$/i;

export function hitapKoduNormal(v) { return HITAP_KODLARI.includes(v) ? v : 'otomatik'; }

// Yetkili alanını çözümler: { ad: 'Yusuf Bey' | 'Deniz Aksoy' | null, metin: 'Merhaba Yusuf Bey,' | 'Merhabalar,', kaynak }
export function hitapBelirle(contact, secim = 'otomatik') {
  const mod = hitapKoduNormal(secim);
  let s = String(contact || '').replace(/\s+/g, ' ').trim();
  // birden fazla kişi / unvanlı yazımlar: "Yusuf Kaya / Satın Alma" → ilk kişi
  s = s.split(/\s*[\/;|]\s*|\s+-\s+|,\s*/)[0].trim();
  while (ON_EK_RE.test(s)) s = s.replace(ON_EK_RE, '').trim();
  const yok = (kaynak) => ({ ad: null, metin: 'Merhabalar,', kaynak });
  if (!s) return yok('ad_yok');
  if (/[0-9@]/.test(s) || BIRIM_RE.test(s) || !/^[\p{L}.'’\- ]+$/u.test(s)) return yok('kisi_degil');
  const kayitli = s.match(SON_EK_RE);
  if (kayitli) {
    // kayıtta zaten "Bey" / "Hanım" var: olduğu gibi kullanılır, tekrar eklenmez
    const ek = /^(hanım|hanim|hanımefendi|hn\.?)$/i.test(kayitli[1]) ? 'Hanım' : 'Bey';
    let ad = s.slice(0, kayitli.index).trim();
    while (SON_EK_RE.test(ad)) ad = ad.replace(SON_EK_RE, '').trim(); // "Yusuf Bey Bey" gibi yinelenen ek
    if (!ad) return yok('ad_yok');
    const adlar = ad.split(' ').map(buyukBas).join(' ');
    return { ad: `${adlar} ${ek}`, metin: `Merhaba ${adlar} ${ek},`, kaynak: 'kayit' };
  }
  const parca = s.split(' ').filter(Boolean).map(buyukBas);
  const tam = parca.join(' ');
  const verilen = (parca.length >= 2 ? parca.slice(0, -1) : parca).join(' ');
  if (mod === 'hitapsiz') return { ad: tam, metin: `Merhaba ${tam},`, kaynak: 'hitapsiz' };
  if (mod === 'bey' || mod === 'hanim') {
    const ek = mod === 'bey' ? 'Bey' : 'Hanım';
    return { ad: `${verilen} ${ek}`, metin: `Merhaba ${verilen} ${ek},`, kaynak: 'secim' };
  }
  const ilk = kucuk(parca[0]);
  const e = ERKEK.has(ilk), k = KADIN.has(ilk);
  if (e !== k) {
    const ek = e ? 'Bey' : 'Hanım';
    return { ad: `${verilen} ${ek}`, metin: `Merhaba ${verilen} ${ek},`, kaynak: 'otomatik' };
  }
  // otomatik belirlenemedi: tahmin yürütülmez, ad hitapsız yazılır
  return { ad: tam, metin: `Merhaba ${tam},`, kaynak: 'belirsiz' };
}

export const hitapMetni = (contact, secim) => hitapBelirle(contact, secim).metin;

// Teklif PDF'i resmî hitapla başlar: "Sayın Yusuf Bey," — ad yoksa önceki gibi "Sayın yetkili,"
export const pdfHitapMetni = (contact, secim) => { const h = hitapBelirle(contact, secim); return h.ad ? `Sayın ${h.ad},` : 'Sayın yetkili,'; };
