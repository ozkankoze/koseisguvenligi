"""Üretici (BOZZYS / Wenzhou Boshi, oshalock.com) ürün sayfalarından teknik metin çıkarır.
Kullanım: python3 tools/uretici-katalog.py <html_klasoru> <url_listesi> > api/_lib/bilgi/uretici.json
Yalnızca model kodu, başlık, kısa teknik metin ve kaynak adresi saklanır (ürün sitesi metni değiştirilmez)."""
import sys, re, json, html, os, glob

klasor, url_dosya = sys.argv[1], sys.argv[2]
urls = [u.strip() for u in open(url_dosya) if u.strip()]
ad2url = {re.sub(r'/', '__', u.replace('https://www.oshalock.com/', '')) + '.html': u for u in urls}

def temiz(s):
    s = re.sub(r'\s+', ' ', s)
    s = re.sub(r'<(script|style)[^>]*>.*?</\1>', ' ', s, flags=re.S | re.I)
    s = re.sub(r'<br\s*/?>|</p>|</li>|</h\d>|</div>', '\n', s, flags=re.I)
    s = re.sub(r'</t[dh]>', ' | ', s, flags=re.I)
    s = re.sub(r'</tr>', '\n', s, flags=re.I)
    s = re.sub(r'<[^>]+>', ' ', s)
    s = html.unescape(s).replace('\xa0', ' ')
    s = re.sub(r'[ \t]+', ' ', s)
    return '\n'.join(l.strip(' |') for l in s.split('\n') if l.strip(' |'))

GEREKSIZ = re.compile(r'BOZZYS electrical safety locks are suitable|We also independently develop|WE ARE HERE TO SUPPORT|Further information or a personal|RELATED PRODUCTS|YOU MAY ALSO', re.I)
KOD = re.compile(r'\bBD-?[A-Z]{0,4}\d{1,4}[A-Z0-9]*(?:-[A-Z0-9]{1,6})*(?:\s*/\s*(?:BD-)?[A-Z]{0,4}\d{1,4}[A-Z0-9]*(?:-[A-Z0-9]{1,6})*)*', re.I)

def kod_ac(s):
    s = s.upper().replace(' ', '')
    parcalar = s.split('/')
    out = []
    onek = None
    for p in parcalar:
        if not p: continue
        if not p.startswith('BD-'):
            p = 'BD-' + p.lstrip('BD') if p.startswith('BD') else 'BD-' + p
        out.append(p)
    return out

kayitlar = []
KODTEK = re.compile(r'^(BD-?[A-Z]{0,4}\d{1,4}[A-Z0-9]*(?:-[A-Z0-9]{1,6})*)\b[\s:|\-–]*(.*)$', re.I)
for f in sorted(glob.glob(os.path.join(klasor, '*.html'))):
    ad = os.path.basename(f)
    s = open(f, encoding='utf-8', errors='ignore').read()
    s = re.sub(r'<!--.*?-->', ' ', s, flags=re.S)  # gizlenmiş genel tanıtım blokları
    m = re.search(r'<div class="xh">(.*?)</div>', s, re.S)
    if not m: continue
    xh = temiz(m.group(1))
    bas = re.search(r'<h1 class="title">(.*?)</h1>', s, re.S)
    baslik = temiz(bas.group(1)) if bas else ''
    t = re.search(r'<h1 class="title">.*?</h1>\s*<div class="text">(.*?)</div>\s*<div class="get">', s, re.S)
    ozet = temiz(t.group(1)) if t else ''
    r = re.search(r'<div class="con-video">.*?<div class="right">(.*?)</div>\s*</div>', s, re.S)
    sag = temiz(r.group(1)) if r else ''
    # Model seçimi: "Model: BD-X / Description: ..." ya da "BD-X | açıklama" satırları (tablo dahil)
    secim = []
    sat = [l for l in sag.split('\n') if not GEREKSIZ.search(l)]
    for i_, l in enumerate(sat):
        mm = re.match(r'^Model\s*[:：]\s*(BD-?\S+)\s*(.*)$', l, re.I)
        if mm:
            parca = [mm.group(2)] if mm.group(2) else []
            for l2 in sat[i_ + 1:i_ + 5]:
                if re.match(r'^Model\s*[:：]', l2, re.I) or ':' not in l2[:40]: break
                parca.append(l2)
            acik = ' · '.join(parca)
            for k in kod_ac(mm.group(1)): secim.append({'kod': k, 'aciklama': acik.strip()})
            continue
        mm = KODTEK.match(l)
        if mm and mm.group(2) and not re.match(r'^\d+$', mm.group(2).strip()):
            for k in kod_ac(mm.group(1)): secim.append({'kod': k, 'aciklama': mm.group(2).strip(' |')})
    kodlar = []
    for k in KOD.findall(xh):
        for x in kod_ac(k):
            if x not in kodlar: kodlar.append(x)
    for x in secim:
        if x['kod'] not in kodlar: kodlar.append(x['kod'])
    seri = bool(re.search(r'SERIES|SERIE', xh, re.I))
    kayitlar.append({'kaynak': ad2url.get(ad, 'https://www.oshalock.com/' + ad.replace('__', '/').replace('.html', '')), 'xh': xh, 'baslik': baslik, 'kodlar': kodlar, 'seri': seri, 'ozet': ozet[:1500], 'secim': secim[:40]})

json.dump({'uretici': 'BOZZYS (Wenzhou Boshi) — oshalock.com', 'alindi': '2026-12-25', 'kayitlar': kayitlar}, sys.stdout, ensure_ascii=False, indent=0)
