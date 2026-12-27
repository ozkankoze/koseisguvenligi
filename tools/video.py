#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Köse İş Güvenliği Video Merkezi üreticisi. Kullanım: content/video/README.md

  python3 tools/video.py hazirla <video.mp4> --slug <slug> [--kapak-sn 3.3]   web kopyaları ve kapakları üretir
  python3 tools/video.py kontrol                                              tüm kayıtları denetler (dosya yazmaz)
  python3 tools/video.py onizleme [--cikti test-out/onizleme]                 taslaklar DAHİL ayrı bir önizleme kopyası
  python3 tools/video.py onayla <slug> --onaylayan "Ad Soyad, unvan"          teknik onayı kaydeder, temiz kaydı kayitlar/ altına yazar
  python3 tools/video.py yayindan-kaldir <slug>                               yayındaki kaydı siler, taslak kalır
  python3 tools/video.py cek [adres]                                          yönetim panelinde yayınlanan kayıtları ve kapakları alır
  python3 tools/video.py uret                                                 yalnızca YAYINDA olanları siteye işler

Kural: durum "yayinda" olsa bile teknik onayı eksik, onay bekleyen maddesi olan ya da onaydan sonra
video değişmiş bir kayıt varsa üretim hata verip durur; hiçbir dosya yazılmaz.
Depo herkese açıktır: taslaklar, onay notları ve uzman adları content/video/taslaklar/ altında kalır (git'e girmez).
"""
import argparse, datetime, glob, hashlib, html, json, os, re, shutil, subprocess, sys, tempfile, urllib.parse, urllib.request
from urllib.parse import quote

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(KOK, 'tools'))
from blog import set_head, crumbs, trdate, ORG, SITE, BRAND  # ortak sayfa kalıbı

E = html.escape
KAYIT = os.environ.get('VIDEO_KAYIT') or os.path.join(KOK, 'content/video/kayitlar')
TASLAK = os.environ.get('VIDEO_TASLAK') or os.path.join(KOK, 'content/video/taslaklar')
MEDYA = os.environ.get('VIDEO_MEDYA') or os.path.join(KOK, 'content/video/medya')
WA = 'https://wa.me/905422371283?text='
WAIC = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.5-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>'
OYNAT = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>'

# anahtar: (görünen ad, katalog kategori sayfası veya None). Sıra, filtre sırasıdır; videosu olmayan kategori hiç gösterilmez.
KATEGORILER = {
    'emniyet-asma-kilitleri': ('Emniyet asma kilitleri', '/emniyet-asma-kilitler/'),
    'salter-ve-sigorta-kilitleri': ('Şalter ve sigorta kilitleri', '/salter-kilitleme-ekipmanlari/'),
    'vana-kilitleme': ('Vana kilitleme', '/vana-kilitleme-ekipmanlari/'),
    'kablo-kilitleme': ('Kablo kilitleme', '/kablo-kilitleme-ekipmanlari/'),
    'coklandiricilar': ('Çoklandırıcılar (Hasp)', '/coklandiricilar/'),
    'fis-ve-pnomatik-kilitleme': ('Fiş ve pnömatik kilitleme', '/pnomatik-baglanti-kilitleme-ekipmanlari/'),
    'eked-uyari-etiketleri': ('EKED uyarı etiketleri', '/eked-uyari-etiketleri/'),
    'eked-istasyonlari': ('EKED istasyonları', '/eked-istasyon-modelleri/'),
    'grup-kilitleme-kutulari': ('Grup kilitleme kutuları', '/grup-kilitleme-kutulari-ve-eked-cantalari/'),
    'eked-loto-setleri': ('EKED / LOTO setleri', '/eked-setleri/'),
    'egitim-ve-bilgilendirme': ('Eğitim ve bilgilendirme', None),
    'urun-karsilastirmalari': ('Ürün karşılaştırmaları', None),
}
TEMSILI = 'Bu video temsili bir animasyondur. Eksiksiz bir EKED / LOTO prosedürü değildir ve iş güvenliği eğitiminin yerine geçmez.'
BAS, SON = '<!-- video-merkezi:basla -->', '<!-- video-merkezi:bitir -->'
NAV = '<a href="/videolar/">Video Merkezi</a>'
DEPO_SINIRI_MB = 50  # /video/ altındaki MP4 toplamı; üstü için YouTube veya nesne deposu (kaynak.tur "url") kullanılır
METIN_ETIKET = re.compile(r'</?b>|</a>|<a href="(?:/(?!/)|#|https://)[^"<>\s]*">')
ALT = '<li><a href="/videolar/">Video Merkezi</a></li>'


class Hata(Exception):
    pass


def oku(p):
    with open(p, encoding='utf-8', newline='') as f:
        return f.read()


def yaz(p, s):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    if os.path.isfile(p) and oku(p) == s:
        return
    with open(p, 'w', encoding='utf-8', newline='') as f:
        f.write(s)


def bugun():
    return os.environ.get('VIDEO_BUGUN') or datetime.date.today().isoformat()


def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def surum(kok, yol):
    return hashlib.md5(open(os.path.join(kok, yol), 'rb').read()).hexdigest()[:8]


# ---------------------------------------------------------------- katalog (tek kaynak: yayındaki ürün sayfaları)
def duz(s):
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', s))).strip()


def katalog(kok):
    out = {}
    for f in glob.glob(os.path.join(kok, 'urun/*/index.html')):
        h = temizle(oku(f))
        satir = [(duz(k), duz(v)) for k, v in re.findall(r'<tr><th scope="row">(.*?)</th><td>(.*?)</td></tr>', h, re.S)]
        kod = dict(satir).get('Ürün kodu')
        if not kod:
            continue
        slug = os.path.basename(os.path.dirname(f))
        renk = re.search(r'<h2>Renk seçenekleri</h2>.*?</div>', h, re.S)
        kat = re.search(r'<th scope="row">Kategori</th><td><a class="lnk" href="(/[^"]+/)"', h)
        out[kod] = {'kod': kod, 'slug': slug, 'url': f'/urun/{slug}/', 'ad': duz(re.search(r'<h1>(.*?)</h1>', h, re.S).group(1)),
                    'gorsel': re.search(r'<img src="(/urunler/[^"]+)"', h[h.find('<div class="prod">'):]).group(1),
                    'ozellik': [(k, v) for k, v in satir if k not in ('Ürün kodu', 'Kategori')], 'katsayfa': kat.group(1) if kat else '/katalog/',
                    'aile': re.findall(r'href="/urun/([^/"]+)/"', renk.group(0)) if renk else []}
    return out


def kapsam(v, kat):
    """Kaydın geçerli olduğu ürün kodları (renk_varyantlari açıksa renk ailesi dahil) ve hata listesi."""
    err, kodlar = [], []
    bysl = {p['slug']: p for p in kat.values()}
    for k in v.get('urunler', []):
        if k not in kat:
            err.append(f'katalogda olmayan ürün kodu: {k}')
            continue
        kodlar.append(k)
        if v.get('renk_varyantlari'):
            asil = [s for s in kat[k]['ozellik'] if s[0] != 'Renk']
            for s in kat[k]['aile']:
                p = bysl.get(s)
                if not p or p['kod'] in kodlar:
                    continue
                if [x for x in p['ozellik'] if x[0] != 'Renk'] != asil:
                    err.append(f'{p["kod"]}: renk dışındaki teknik bilgileri {k} ile aynı değil; ortak video kullanılamaz')
                kodlar.append(p['kod'])
    return kodlar, err


# ---------------------------------------------------------------- kayıtlar ve denetim
def medya_yolu(v, ad):
    for d in (os.path.join(MEDYA, v['slug']), os.path.join(KOK, 'video', v['slug'])):
        if ad and os.path.isfile(os.path.join(d, ad)):
            return os.path.join(d, ad)
    return None


def kaynak_ozeti(v):
    """Onayın bağlı olduğu video: YouTube'da kimlik, MP4'te özgün dosyanın özeti."""
    k = v.get('kaynak') or {}
    return 'youtube:' + str(k.get('id')) if k.get('tur') == 'youtube' else v.get('medya', {}).get('ozgun_sha256')


def acik_kopya(v):
    """Herkese açık depoya girecek kayıt: iç notlar, bekleyen maddeler, uzman adı ve özgün dosya adı çıkarılır."""
    d = {k: x for k, x in v.items() if not k.startswith('_') and k not in ('onay_bekleyenler', 'ic_notlar')}
    d['medya'] = {k: x for k, x in v['medya'].items() if k != 'ozgun_ad'}
    d['teknik_onay'] = {k: v['teknik_onay'][k] for k in ('tarih', 'ozet')}
    return d


def metin_denetle(v):
    """Sayfaya HTML olarak giren alanlarda yalnızca bağlantı ve kalın yazı; diğer alanlarda hiç etiket olamaz."""
    zengin = v.get('anlatim', []) + v.get('guvenlik_notlari', []) + v.get('kullanim_alanlari', []) + [x for a in v.get('adimlar', []) for x in (a.get('metin', ''), a.get('uyari') or '')] + [c for _, c in v.get('sss', [])]
    duzm = [v.get(k) or '' for k in ('baslik', 'seo_baslik', 'seo_aciklama', 'ozet', 'kart_metni', 'model')] + [a.get('baslik', '') for a in v.get('adimlar', [])] + [q for q, _ in v.get('sss', [])]
    return [f'izin verilmeyen HTML: {x[:60]}' for x in zengin if re.search(r'[<>]', METIN_ETIKET.sub('', x))] + [f'düz metin alanında < veya > olamaz: {x[:60]}' for x in duzm if re.search(r'[<>]', x)]


def denetle(v, kat, slugs):
    err = []
    for k in ('id', 'baslik', 'slug', 'seo_baslik', 'seo_aciklama', 'ozet', 'kategori', 'kaynak', 'medya', 'dil', 'anlatim', 'durum'):
        if not v.get(k):
            err.append(f'{k} eksik')
    if err:
        return err
    err += metin_denetle(v)
    if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', v['slug']):
        err.append('slug yalnızca a-z, 0-9 ve - içermeli')
    if len(v['seo_baslik']) > 70:
        err.append(f'seo_baslik {len(v["seo_baslik"])} > 70 karakter')
    if not 110 <= len(v['seo_aciklama']) <= 160:
        err.append(f'seo_aciklama {len(v["seo_aciklama"])} karakter (110–160 olmalı)')
    if v['kategori'] not in KATEGORILER:
        err.append(f'bilinmeyen kategori: {v["kategori"]}')
    if v['durum'] not in ('taslak', 'yayinda'):
        err.append('durum "taslak" veya "yayinda" olmalı')
    kodlar, e2 = kapsam(v, kat)
    err += e2
    if not kodlar and v['kategori'] not in ('egitim-ve-bilgilendirme', 'urun-karsilastirmalari'):
        err.append('en az bir ürün kodu gerekli')
    for k in v.get('ilgili_urunler', []):
        if k not in kat:
            err.append(f'ilgili_urunler: katalogda yok: {k}')
    for s in v.get('ilgili_videolar', []):
        if s not in slugs:
            err.append(f'ilgili video yok: {s}')
    m, t = v['medya'], v['kaynak'].get('tur')
    if not isinstance(m.get('sure'), (int, float)) or m['sure'] <= 0:
        err.append('medya.sure eksik (önce "hazirla" komutunu çalıştırın)')
    if not all(isinstance(m.get(k), int) and 0 < m[k] < 10000 for k in ('genislik', 'yukseklik')):
        err.append('medya.genislik / yukseklik geçersiz')
    for k in ('kapak', 'kapak_kucuk', 'kapak_paylasim') + (('video', 'video_mobil') if t == 'dosya' else ()):
        if not re.fullmatch(r'[\w-][\w.-]*', str(m.get(k))):
            err.append(f'medya.{k}: geçersiz dosya adı')
        elif not medya_yolu(v, m.get(k)):
            err.append(f'medya.{k}: dosya bulunamadı')
    if t == 'youtube' and not re.fullmatch(r'[\w-]{11}', v['kaynak'].get('id', '')):
        err.append('kaynak.id geçerli bir YouTube kimliği değil')
    if t == 'url':
        for k in ('url', 'url_mobil'):
            if (k == 'url' or v['kaynak'].get(k)) and not re.fullmatch(r'https://[^\s"<>]+\.mp4', v['kaynak'].get(k) or ''):
                err.append(f'kaynak.{k} https ile başlayan .mp4 adresi olmalı')
    if v.get('youtube') and not re.fullmatch(r'[\w-]{11}', v['youtube']):
        err.append('youtube alanı geçerli bir YouTube kimliği değil')
    if t not in ('dosya', 'url', 'youtube'):
        err.append('kaynak.tur dosya, url veya youtube olmalı')
    if v['durum'] == 'yayinda':  # yayın kilidi
        o = v.get('teknik_onay') or {}
        if v.get('onay_bekleyenler'):
            err.append('YAYIN KİLİDİ: onay bekleyen madde var: ' + ' | '.join(v['onay_bekleyenler']))
        if not o.get('tarih') or not o.get('ozet'):
            err.append('YAYIN KİLİDİ: teknik onay yok')
        elif o['ozet'] != kaynak_ozeti(v):
            err.append('YAYIN KİLİDİ: video onaydan sonra değişmiş; yeniden onay gerekli')
        if not re.fullmatch(r'\d{4}-\d\d-\d\d', v.get('yayin_tarihi') or ''):
            err.append('yayin_tarihi eksik')
        elif v['yayin_tarihi'] > bugun():
            err.append(f'yayin_tarihi ileri tarihli: {v["yayin_tarihi"]}')
    return err


def yukle(kat, taslak=False):
    """kayitlar/: herkese açık, yalnızca yayındakiler. taslaklar/: yerel; önizlemede aynı slug'ın açık kaydının yerine geçer."""
    hatalar, acik, yerel = {}, [], []
    for f in sorted(glob.glob(os.path.join(KAYIT, '*.json'))):
        v = json.loads(oku(f))
        v['_dosya'] = f
        acik.append(v)
        if v.get('durum') != 'yayinda' or v.get('onay_bekleyenler') or v.get('ic_notlar') or 'onaylayan' in (v.get('teknik_onay') or {}) or 'ozgun_ad' in v.get('medya', {}):
            hatalar['kayitlar/' + os.path.basename(f)] = ['herkese açık klasörde taslak ya da iç bilgi var; taslaklar/ altına taşıyın ("onayla" temiz kopyayı kendisi yazar)']
    if taslak:
        for f in sorted(glob.glob(os.path.join(TASLAK, '*.json'))):
            v = json.loads(oku(f))
            v['_dosya'] = f
            yerel.append(v)
    hepsi = [v for v in acik if v.get('slug') not in {x.get('slug') for x in yerel}] + yerel
    slugs = {v.get('slug') for v in hepsi}
    if len(slugs) != len(hepsi) or len({v.get('id') for v in hepsi}) != len(hepsi):
        hatalar['_'] = ['tekrarlanan slug veya id']
    for v in hepsi:
        e = denetle(v, kat, slugs)
        if e:
            hatalar[os.path.basename(v['_dosya'])] = e
        else:
            v['_kodlar'] = kapsam(v, kat)[0]
    if hatalar:
        raise Hata(json.dumps(hatalar, ensure_ascii=False, indent=1))
    return sorted(hepsi, key=lambda v: (v.get('yayin_tarihi') or '9999', v['id']), reverse=True)


# ---------------------------------------------------------------- parçalar
def sure_yazi(s):
    s = int(round(s))
    return f'{s // 60}:{s % 60:02d}'


def sure_soz(s):
    s = int(round(s))
    return ' '.join(x for x in (f'{s // 60} dakika' if s >= 60 else '', f'{s % 60} saniye' if s % 60 else '') if x)


def sure_iso(s):
    s = int(round(s))
    return 'PT' + (f'{s // 60}M' if s >= 60 else '') + (f'{s % 60}S' if s % 60 or s < 60 else '')


def m_url(v, k):
    return f'/video/{v["slug"]}/{v["medya"][k]}'


def ana_kod(v):
    """Kartta gösterilecek kısa model kodu."""
    return v.get('model') or (v['urunler'][0] if v.get('urunler') else '')


def oynatici(v, tembel):
    """Gerçek <video> öğesi: preload=none (oynatılana kadar video inmez), autoplay yok, yerleşik kontroller.
    tembel=True (ürün sayfası): kapak da ekrana yaklaşınca yüklenir."""
    m, t = v['medya'], v['kaynak']['tur']
    kapak = f'data-poster="{m_url(v, "kapak")}"' if tembel else f'poster="{m_url(v, "kapak")}"'
    etiket = f'Videoyu oynat: {v["baslik"]} ({sure_soz(m["sure"])})'
    btn = f'<button class="vp-play" type="button" hidden aria-label="{E(etiket)}">{OYNAT}</button>'
    oran = f'style="aspect-ratio:{m["genislik"]}/{m["yukseklik"]}"'
    if t == 'youtube':
        return (f'<div class="vp" data-vp data-yt="{v["kaynak"]["id"]}" data-ad="{E(v["baslik"])}" {oran}><img src="{m_url(v, "kapak")}" alt="" width="{m["genislik"]}" height="{m["yukseklik"]}"{" loading=lazy" if tembel else ""}>'
                f'{btn}<a class="vp-yt" href="https://www.youtube.com/watch?v={v["kaynak"]["id"]}" rel="noopener">Oynattığınızda video YouTube’dan yüklenir. YouTube’da aç</a></div>')
    if t == 'url':
        mob = v['kaynak'].get('url_mobil')
        src = (f'<source src="{E(mob)}" type="video/mp4" media="(max-width:760px)">' if mob else '') + f'<source src="{E(v["kaynak"]["url"])}" type="video/mp4">'
    else:
        src = (f'<source src="{m_url(v, "video_mobil")}" type="video/mp4" media="(max-width:760px)">'
               f'<source src="{m_url(v, "video")}" type="video/mp4">')
    wa = WA + quote(f'Merhaba, "{v["baslik"]}" videosu açılmıyor. Yardımcı olabilir misiniz?')
    return (f'<div class="vp" data-vp {oran}><video controls playsinline preload="none" {kapak} width="{m["genislik"]}" height="{m["yukseklik"]}" aria-label="{E(v["baslik"])}">{src}'
            f'<p>Tarayıcınız bu videoyu oynatamıyor.</p></video>{btn}'
            f'<div class="vp-err" role="alert" hidden><b>Video yüklenemedi.</b><span>Bağlantınızı kontrol edip yeniden deneyin. Anlatımın tamamı video sayfasında yazılı olarak da bulunur.</span><span class="vp-errb"><button type="button" class="btn red sm" data-tekrar>Yeniden dene</button><a class="btn ln sm" href="{wa}">WhatsApp’tan sorun</a></span></div></div>')


def kart(v, h='h3', tembel=True):
    ad = KATEGORILER[v['kategori']][0]
    ara = ' '.join([v['baslik'], ad, ' '.join(v['_kodlar']), ana_kod(v), v.get('_adlar', '')])
    sizes = '(max-width:700px) 92vw, (max-width:1100px) 46vw, 400px'
    return (f'<article class="vc" data-c="{v["kategori"]}" data-k="{E(ara)}"><a class="vc-i" href="/videolar/{v["slug"]}/" tabindex="-1" aria-hidden="true">'
            f'<img src="{m_url(v, "kapak_kucuk")}" srcset="{m_url(v, "kapak_kucuk")} 640w, {m_url(v, "kapak")} 1280w" sizes="{sizes}" alt="" width="1280" height="720"{" loading=lazy" if tembel else ""} decoding="async">'
            f'<span class="vc-p">{OYNAT}</span><span class="vc-s"><span class="vh">Süre: </span>{sure_yazi(v["medya"]["sure"])}</span></a>'
            f'<div class="vc-b"><p class="vc-m">{f"<b>{E(ana_kod(v))}</b>" if ana_kod(v) else ""}<span>{E(ad)}</span></p><{h}><a href="/videolar/{v["slug"]}/">{E(v["baslik"])}</a></{h}><p>{E(v.get("kart_metni") or v["ozet"])}</p>'
            f'<a class="btn red sm" href="/videolar/{v["slug"]}/" aria-label="Videoyu izle: {E(v["baslik"])}">Videoyu izle</a></div></article>')


def stil(kok):
    return f'<link rel="stylesheet" href="/assets/video.css?v={surum(kok, "assets/video.css")}">'


def betik(kok):
    return f'<script src="/assets/video.js?v={surum(kok, "assets/video.js")}" defer></script>'


def urun_karti(kok, p):
    """Kategori sayfasındaki hazır ürün kartı (renk seçimi ve Teklife ekle ile birlikte) aynen kullanılır."""
    f = os.path.join(kok, p['katsayfa'].strip('/'), 'index.html')
    if os.path.isfile(f):
        for a in re.findall(r'<article class="pc\b.*?</article>', oku(f), re.S):
            if f'href="{p["url"]}"' in a or f'&quot;{p["kod"]}&quot;' in a:
                return re.sub(r'(<img (?![^>]*loading=)[^>]*?)>', r'\1 loading="lazy">', a)
    return ''


def ld_video(v):
    m = v['medya']
    d = {'@type': 'VideoObject', '@id': f'{SITE}/videolar/{v["slug"]}/#video', 'name': v['baslik'], 'description': v['ozet'],
         'thumbnailUrl': [SITE + m_url(v, 'kapak_paylasim'), SITE + m_url(v, 'kapak')], 'duration': sure_iso(m['sure']), 'inLanguage': 'tr-TR',
         'publisher': {'@id': SITE + '/#org'}, 'transcript': ' '.join(duz(p) for p in v['anlatim'])}
    if v.get('yayin_tarihi'):
        d['uploadDate'] = v['yayin_tarihi'] + 'T09:00:00+03:00'
    t = v['kaynak']['tur']
    if t == 'youtube':
        d['embedUrl'] = f'https://www.youtube-nocookie.com/embed/{v["kaynak"]["id"]}'
    else:
        d['contentUrl'] = v['kaynak']['url'] if t == 'url' else SITE + m_url(v, 'video')
        if v.get('youtube'):
            d['sameAs'] = f'https://www.youtube.com/watch?v={v["youtube"]}'
    if m['sure'] >= 30 and v.get('adimlar') and t != 'youtube':  # Google önemli anlar için en az 30 sn ister
        d['hasPart'] = [{'@type': 'Clip', 'name': a['baslik'], 'startOffset': a['sn'], 'endOffset': a['bitis'],
                         'url': f'{SITE}/videolar/{v["slug"]}/?t={int(a["sn"])}'} for a in v['adimlar']]
    return d


# ---------------------------------------------------------------- sayfalar
def kalip(kok):
    t = temizle(oku(os.path.join(kok, 'rehber/index.html'))).replace(' aria-current="page"', '')
    bas, kalan = t.split('<main id="icerik">', 1)
    return bas, kalan.split('</main>', 1)[1]


def bas_hazirla(kok, bas, baslik, aciklama, yol, gorsel, tur, ld, ek='', taslak=False):
    b = set_head(bas, baslik, aciklama, SITE + yol, gorsel, tur, ld)
    if taslak:
        b, n = re.subn(r'<meta name="robots" content="[^"]*">', '<meta name="robots" content="noindex, nofollow">', b)
        if n != 1:
            raise Hata('robots etiketi bulunamadı')
    return b.replace('</head>', ek + stil(kok) + '\n</head>', 1)


def detay(kok, v, videolar, kat, bas, son, bicim):
    m, taslak = v['medya'], v['durum'] != 'yayinda'
    yol = f'/videolar/{v["slug"]}/'
    kad, ksayfa = KATEGORILER[v['kategori']]
    urun = kat[v['urunler'][0]] if v.get('urunler') else None
    ch, cld = crumbs([('Ana sayfa', '/'), ('Video Merkezi', '/videolar/'), (v['baslik'], yol)])
    sor = WA + quote(f'Merhaba, "{v["baslik"]}" videosunu izledim' + (f' ({ana_kod(v)})' if urun else '') + '. Teknik destek almak istiyorum.')
    meta = [f'<li><b>Süre</b> {sure_soz(m["sure"])}</li>']
    if urun:
        meta.append(f'<li><b>Ürün kodu</b> <a class="lnk" href="{urun["url"]}">{E(urun["kod"])}</a></li>')
    meta.append(f'<li><b>Kategori</b> <a class="lnk" href="{ksayfa or "/videolar/?k=" + v["kategori"]}">{E(kad)}</a></li>')
    if v.get('yayin_tarihi'):
        meta.append(f'<li><b>Yayın</b> <time datetime="{v["yayin_tarihi"]}">{trdate(v["yayin_tarihi"])}</time></li>')
    if v.get('youtube') and v['kaynak']['tur'] != 'youtube':
        meta.append(f'<li><a class="lnk" href="https://www.youtube.com/watch?v={v["youtube"]}" rel="noopener">YouTube’da izle</a></li>')
    g = [f'<h2 id="ozet">Videoda ne anlatılıyor?</h2>' + ''.join(f'<p>{p}</p>' for p in v['anlatim'])]
    toc = [('ozet', 'Videoda ne anlatılıyor?')]
    if v.get('adimlar'):
        toc.append(('adimlar', 'Kullanım adımları'))
        li = ''
        for a in v['adimlar']:
            z = (f'<button type="button" class="vt" data-t="{a["sn"]}" aria-label="Videoyu {sure_yazi(a["sn"])} anından oynat">{sure_yazi(a["sn"])}</button>'
                 if v['kaynak']['tur'] != 'youtube' else f'<span class="vt">{sure_yazi(a["sn"])}</span>')
            li += f'<li><div>{z}<h3>{E(a["baslik"])}</h3></div><p>{a["metin"]}</p>' + (f'<p class="vwarn"><b>Önemli:</b> {a["uyari"]}</p>' if a.get('uyari') else '') + '</li>'
        g.append(f'<h2 id="adimlar">Kullanım adımları</h2><ol class="vsteps">{li}</ol>')
    if v.get('guvenlik_notlari'):
        toc.append(('guvenlik', 'Güvenlik uyarıları'))
        g.append('<h2 id="guvenlik">Önemli güvenlik uyarıları</h2><ul class="vsafe">' + ''.join(f'<li>{x}</li>' for x in v['guvenlik_notlari']) + '</ul>')
    if v.get('kullanim_alanlari'):
        toc.append(('kullanim', 'Kullanım alanları'))
        g.append('<h2 id="kullanim">Kullanım alanları</h2><ul>' + ''.join(f'<li>{x}</li>' for x in v['kullanim_alanlari']) + '</ul>')
    if urun:
        toc.append(('teknik', 'Teknik özellikler'))
        g.append(f'<h2 id="teknik">Teknik özellikler</h2><p>Aşağıdaki bilgiler <a href="{urun["url"]}">{E(urun["kod"])} ürün kaydından</a> alınmıştır.</p><table class="spec"><tbody>'
                 + ''.join(f'<tr><th scope="row">{E(k)}</th><td>{E(d)}</td></tr>' for k, d in [('Ürün kodu', urun['kod'])] + urun['ozellik']) + '</tbody></table>')
        aile = [kat[k] for k in v['_kodlar'] if k != urun['kod']]
        if aile:
            g.append(f'<p>Bu anlatım aynı modelin diğer renkleri için de geçerlidir: ' + ', '.join(f'<a href="{p["url"]}">{E(p["kod"])}</a>' for p in aile) + '.</p>')
    if v.get('sss'):
        toc.append(('sss', 'Sık sorulan sorular'))
        g.append('<h2 id="sss">Sık sorulan sorular</h2>' + ''.join(f'<details class="q"{" open" if i == 0 else ""}><summary>{E(q)}</summary><p>{a}</p></details>' for i, (q, a) in enumerate(v['sss'])))
    yan = ''
    if urun:
        yan = (f'<div class="vbuy"><a href="{urun["url"]}"><img src="{urun["gorsel"]}" alt="{E(urun["kod"] + " " + urun["ad"])}" width="480" height="480" loading="lazy"></a><span class="code">{E(urun["kod"])}</span><b>{E(urun["ad"])}</b>'
               f'<a class="btn red" href="{urun["url"]}">Ürünü incele</a>'
               f'<button type="button" class="add" data-code="{E(urun["kod"])}" data-name="{E(urun["ad"])}" data-img="{urun["gorsel"]}">Teklife ekle</button>'
               f'<a class="btn ln" href="/teklif-al/">Teklif al</a><a class="btn wa2" href="{sor}">{WAIC}Teknik destek al</a></div>')
    else:
        yan = f'<div class="vbuy"><a class="btn red" href="/teklif-al/">Teklif al</a><a class="btn wa2" href="{sor}">{WAIC}Teknik destek al</a></div>'
    toch = '<nav class="vtoc" aria-label="Bu sayfada"><b>Bu sayfada</b>' + ''.join(f'<a href="#{i}">{E(t)}</a>' for i, t in toc) + '</nav>'
    kartlar = ''.join(dict.fromkeys(filter(None, (urun_karti(kok, kat[k]) for k in v.get('urunler', []) + v.get('ilgili_urunler', [])))))
    sirali = [x for s in v.get('ilgili_videolar', []) for x in videolar if x['slug'] == s]
    sirali += [x for x in videolar if x['kategori'] == v['kategori']] + videolar
    benzer = [x for x in {x['slug']: x for x in sirali if x['slug'] != v['slug']}.values()][:3]
    uyari = f'<p class="vtaslak"><b>Önizleme:</b> Bu video henüz yayında değildir. Onay bekleyenler: {E("; ".join(v.get("onay_bekleyenler") or ["teknik onay"]))}</p>' if taslak else ''
    govde = f'''<section class="vhead"><div class="wrap">{ch}{uyari}<h1>{E(v["baslik"])}</h1>
{oynatici(v, False)}
<ul class="vmeta">{"".join(meta)}</ul>{f'<p class="vtem">{TEMSILI}</p>' if v.get("temsili_animasyon") else ''}</div></section>
<section class="band"><div class="wrap art-wrap"><article class="art"><div class="answer"><b>Kısa özet</b><p>{E(v["ozet"])}</p></div>{"".join(g)}</article>
<aside class="vside">{yan}{toch}</aside></div></section>
{f'<section class="band alt"><div class="wrap"><div class="sec-h"><h2>İlgili ürünler</h2><a class="lnk" href="{ksayfa or "/katalog/"}">Tüm modeller →</a></div><div class="grid">{kartlar}</div></div></section>' if kartlar else ''}
{f'<section class="band"><div class="wrap"><div class="sec-h"><h2>Benzer videolar</h2><a class="lnk" href="/videolar/">Tüm videolar →</a></div><div class="vgrid" data-n="{len(benzer)}">{"".join(kart(x) for x in benzer)}</div></div></section>' if benzer else ''}'''
    graf = [ORG, cld, ld_video(v)]
    if v.get('sss'):
        graf.append({'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': duz(a)}} for q, a in v['sss']]})
    ek = '<meta property="og:image:width" content="1280">\n<meta property="og:image:height" content="720">\n'
    if v['kaynak']['tur'] != 'youtube':
        ek += f'<meta property="og:video" content="{E(v["kaynak"]["url"]) if v["kaynak"]["tur"] == "url" else SITE + m_url(v, "video")}">\n<meta property="og:video:type" content="video/mp4">\n<meta property="og:video:width" content="{m["genislik"]}">\n<meta property="og:video:height" content="{m["yukseklik"]}">\n'
    ek += f'<link rel="preload" as="image" href="{m_url(v, "kapak")}" fetchpriority="high">\n'
    b = bas_hazirla(kok, bas, f'{v["seo_baslik"]} | {BRAND}', v['seo_aciklama'], yol, m_url(v, 'kapak_paylasim'), 'video.other', {'@context': 'https://schema.org', '@graph': graf}, ek, taslak)
    return b + '<main id="icerik">\n' + govde + '\n</main>' + son.replace('</body>', bicim + '\n</body>', 1)


def merkez(kok, videolar, bas, son, bicim):
    ch, cld = crumbs([('Ana sayfa', '/'), ('Video Merkezi', '/videolar/')])
    say = {k: sum(v['kategori'] == k for v in videolar) for k in KATEGORILER}
    cip = f'<button type="button" class="chip on" data-f="all" aria-pressed="true">Tümü <span>{len(videolar)}</span></button>' + ''.join(
        f'<button type="button" class="chip" data-f="{k}" aria-pressed="false">{E(KATEGORILER[k][0])} <span>{n}</span></button>' for k, n in say.items() if n)
    wa = WA + quote('Merhaba, Video Merkezi’nde aradığım ürünün videosunu bulamadım. Yardımcı olabilir misiniz?')
    aciklama = 'Emniyet asma kilitleri, şalter kilitleme ekipmanları, vana kilitleri ve diğer EKED ekipmanlarının kullanımını video anlatımlarla inceleyin.'
    g = f'''<section class="vhead vhub"><div class="wrap">{ch}<h1>EKED / LOTO Video Merkezi</h1><p>{aciklama}</p></div></section>
<section class="band"><div class="wrap"><h2 class="vh">Videolar</h2><form class="frow" id="vform" role="search"><label class="vh" for="vq">Video başlığı, ürün kodu veya kategori ara</label><input id="vq" type="search" placeholder="Video başlığı, ürün kodu veya kategori" autocomplete="off"><output id="vsay" for="vq" aria-live="polite">{len(videolar)} video</output></form>
<div class="chips vchips" id="vchips" role="toolbar" aria-label="Video kategorileri">{cip}</div>
<div class="vgrid" id="vgrid" data-n="{min(len(videolar), 4)}">{"".join(kart(v, tembel=i > 2) for i, v in enumerate(videolar))}</div>
<div class="empty" id="vbos" hidden><b>Aramanıza uygun video bulunamadı.</b><span>Ürün kodunun bir kısmını (ör. G01) deneyin veya kataloğa göz atın.</span><div class="cta"><button class="btn ln sm" type="button" id="vtemizle">Aramayı temizle</button><a class="btn ln sm" href="/katalog/">Kataloğa git</a><a class="btn wa2 sm" href="{wa}">WhatsApp’tan sorun</a></div></div>
<div class="more" hidden><button class="btn ln" type="button" id="vdaha">Daha fazla göster</button></div></div></section>'''
    ld = {'@context': 'https://schema.org', '@graph': [ORG, cld, {'@type': 'CollectionPage', 'name': 'EKED / LOTO Video Merkezi', 'url': SITE + '/videolar/', 'description': aciklama, 'inLanguage': 'tr-TR',
          'mainEntity': {'@type': 'ItemList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'url': f'{SITE}/videolar/{v["slug"]}/', 'name': v['baslik']} for i, v in enumerate(videolar)]}}]}
    b = bas_hazirla(kok, bas, f'EKED / LOTO Video Merkezi: Ürün Kullanım Videoları | {BRAND}', aciklama, '/videolar/', m_url(videolar[0], 'kapak_paylasim'), 'website', ld, taslak=all(v['durum'] != 'yayinda' for v in videolar))
    return b + '<main id="icerik">\n' + g + '\n</main>' + son.replace('</body>', bicim + '\n</body>', 1)


# ---------------------------------------------------------------- mevcut sayfalara ekleme / geri alma
def temizle(h):
    """Üreticinin daha önce eklediği her şeyi çıkarır; sayfa ilk hâline döner."""
    h = re.sub(re.escape(BAS) + r'.*?' + re.escape(SON) + r'\n', '', h, flags=re.S)
    return re.sub(r'<a href="/videolar/"(?: aria-current="page")?>Video Merkezi</a>', '', h.replace(ALT, ''))


def menu_ekle(h, aktif=False):
    n = NAV.replace('">', '" aria-current="page">', 1) if aktif else NAV
    h = re.sub(r'(<a href="/blog/"[^>]*>Blog</a>)(?=<a href="/hakkimizda/")', lambda m: m.group(1) + n, h, count=1)
    return re.sub(r'<li><a href="/blog/"[^>]*>Blog</a></li>', lambda m: m.group(0) + ALT, h, count=1)


def urun_ekle(kok, h, v, kod, bicim):
    i = h.find('<div class="prod">')
    j = h.find('</section>\n', i)
    if i < 0 or j < 0:
        raise Hata(f'{kod}: ürün sayfası yapısı beklenenden farklı')
    j += len('</section>\n')
    fark = f' Videoda {E(v["urunler"][0])} gösterilir; bu ürün aynı modelin farklı rengidir, kullanım biçimi aynıdır.' if kod not in v['urunler'] else ''
    blok = (f'{BAS}{stil(kok)}<section class="band" id="urun-videosu" aria-labelledby="h-vid"><div class="wrap vurun"><div class="vurun-t"><h2 id="h-vid">Ürün Kullanım Videosu</h2><p><b>{E(v["baslik"])}</b></p><p>{E(v.get("kart_metni") or v["ozet"])}{fark}</p>'
            + (f'<p class="note">{TEMSILI}</p>' if v.get('temsili_animasyon') else '')
            + f'<a class="btn ln" href="/videolar/{v["slug"]}/">Ayrıntılı video anlatımı</a></div>{oynatici(v, True)}</div></section>{bicim}{SON}\n')
    return h[:j] + blok + h[j:]


def ana_ekle(kok, h, videolar):
    sec = [v for v in videolar if v.get('ana_sayfada')][:4]
    if not sec:
        return h
    m = re.search(r'<section class="[^"]*" id="araclar"', h)
    if not m:
        raise Hata('ana sayfada #araclar bölümü bulunamadı')
    blok = (f'{BAS}{stil(kok)}<section class="sec vana" id="videolar" aria-labelledby="h-vm"><div class="wrap"><div class="sec-top"><div><p class="eyebrow">Video Merkezi</p><h2 id="h-vm">EKED Ekipmanlarını Uygulamalı Keşfedin</h2><p>Ürün kullanım videolarımızla kilitleme ve etiketleme ekipmanlarını daha yakından tanıyın.</p></div>'
            f'<a class="more" href="/videolar/">Tüm Videoları İncele →</a></div><div class="vgrid" data-n="{len(sec)}">{"".join(kart(v) for v in sec)}</div></div></section>{SON}\n')
    return h[:m.start()] + blok + h[m.start():]


def sitemap(kok, yayin):
    f = os.path.join(kok, 'sitemap.xml')
    s = re.sub(r'<url><loc>' + re.escape(SITE) + r'/videolar/[^<]*</loc>.*?</url>\n', '', oku(f), flags=re.S)
    ns = ' xmlns:video="http://www.google.com/schemas/sitemap-video/1.1"'
    s = s.replace(ns, '')
    if yayin:
        s = s.replace('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"' + ns, 1)
        gun = lambda v: v.get('guncelleme') or v['yayin_tarihi']
        ek = f'<url><loc>{SITE}/videolar/</loc><lastmod>{max(map(gun, yayin))}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>\n'
        for v in yayin:
            t = v['kaynak']['tur']
            yer = (f'<video:player_loc>https://www.youtube-nocookie.com/embed/{v["kaynak"]["id"]}</video:player_loc>' if t == 'youtube'
                   else f'<video:content_loc>{E(v["kaynak"]["url"]) if t == "url" else SITE + m_url(v, "video")}</video:content_loc>')
            ek += (f'<url><loc>{SITE}/videolar/{v["slug"]}/</loc><lastmod>{gun(v)}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority><video:video><video:thumbnail_loc>{SITE}{m_url(v, "kapak_paylasim")}</video:thumbnail_loc>'
                   f'<video:title>{E(v["baslik"])}</video:title><video:description>{E(v["ozet"][:2048])}</video:description>{yer}<video:duration>{int(round(v["medya"]["sure"]))}</video:duration><video:publication_date>{v["yayin_tarihi"]}T09:00:00+03:00</video:publication_date></video:video></url>\n')
        s = s.replace('</urlset>', ek + '</urlset>')
    yaz(f, s)


def llms(kok, yayin):
    f = os.path.join(kok, 'llms.txt')
    s = re.sub(r'## Video Merkezi\n(?:- .*\n)*\n', '', oku(f))
    if yayin:
        b = f'## Video Merkezi\n- [EKED / LOTO Video Merkezi]({SITE}/videolar/)\n' + ''.join(
            f'- [{v["baslik"]}]({SITE}/videolar/{v["slug"]}/): {sure_soz(v["medya"]["sure"])}, yazılı anlatımıyla\n' for v in yayin[:40]) + '\n'
        s = s.replace('## Blog\n', b + '## Blog\n', 1) if '## Blog\n' in s else s.rstrip('\n') + '\n\n' + b
    yaz(f, s)


def isle(kok, videolar, kat):
    """kok altındaki siteyi verilen videolarla günceller. Tekrar çalıştırılabilir; video kalmazsa site ilk hâline döner."""
    for v in videolar:
        v['_adlar'] = ' '.join(kat[k]['ad'] for k in v['_kodlar'])
    yeni, bicim = {}, betik(kok)
    esle = {}
    for v in videolar:  # en yeni video kazanır
        for k in v['_kodlar']:
            esle.setdefault(kat[k]['slug'], (v, k))
    css = surum(kok, 'assets/site.css')
    for f in glob.glob(os.path.join(kok, '**/*.html'), recursive=True):
        yol = os.path.relpath(f, kok).replace(os.sep, '/')
        if re.match(r'(videolar|yonetim|gom|node_modules|test-out|test|content)/', yol):
            continue
        ham = oku(f)
        h = temizle(ham)
        if videolar:
            h = menu_ekle(h)
            h = re.sub(r'/assets/site\.css\?v=[0-9a-f]{8}', '/assets/site.css?v=' + css, h)
            p = re.fullmatch(r'urun/([^/]+)/index\.html', yol)
            if p and p.group(1) in esle:
                h = urun_ekle(kok, h, *esle[p.group(1)], bicim)
            if yol == 'index.html':
                h = ana_ekle(kok, h, videolar)
        if h != ham:
            yeni[f] = h
    if videolar:
        bas, son = kalip(kok)
        bas, son = (re.sub(r'/assets/site\.css\?v=[0-9a-f]{8}', '/assets/site.css?v=' + css, x) for x in (menu_ekle(bas, True), menu_ekle(son)))
        for v in videolar:
            yeni[os.path.join(kok, 'videolar', v['slug'], 'index.html')] = detay(kok, v, videolar, kat, bas, son, bicim)
        # panel, sitede hangi sürümün yayında olduğunu bu dosyadan anlar
        yeni[os.path.join(kok, 'videolar/surum.json')] = json.dumps({v['slug']: v['panel_ozet'] for v in videolar if v.get('panel_ozet')}, sort_keys=True) + '\n'
        yeni[os.path.join(kok, 'videolar/index.html')] = merkez(kok, videolar, bas, son, bicim)
    # buraya kadar hata çıkmadıysa yaz
    for f, h in yeni.items():
        yaz(f, h)
    for v in videolar:
        for k in ('kapak', 'kapak_kucuk', 'kapak_paylasim', 'video', 'video_mobil'):
            ad = v['medya'].get(k)
            if ad and (k.startswith('kapak') or v['kaynak']['tur'] == 'dosya'):
                hedef = os.path.join(kok, 'video', v['slug'], ad)
                if not os.path.isfile(hedef):
                    os.makedirs(os.path.dirname(hedef), exist_ok=True)
                    shutil.copyfile(medya_yolu(v, ad), hedef)
    # yayından kalkan sayfalar ve artık kullanılmayan medya (yalnızca üreticinin kendi klasörleri)
    kal = {v['slug']: {a for a in v['medya'].values() if isinstance(a, str)} for v in videolar}
    for d in glob.glob(os.path.join(kok, 'videolar/*/')):
        if os.path.basename(d.rstrip('/')) not in kal:
            shutil.rmtree(d)
    if not videolar and os.path.isdir(os.path.join(kok, 'videolar')):
        shutil.rmtree(os.path.join(kok, 'videolar'))
    for f in glob.glob(os.path.join(kok, 'video/*/*')):
        s, ad = f.split(os.sep)[-2:]
        if ad not in kal.get(s, ()):
            yedek = os.path.join(MEDYA, s, ad)  # yayından alınan dosya silinmez, yerel medya klasörüne taşınır
            os.makedirs(os.path.dirname(yedek), exist_ok=True)
            os.remove(f) if os.path.isfile(yedek) else shutil.move(f, yedek)
    for d in glob.glob(os.path.join(kok, 'video/*/')) + [os.path.join(kok, 'video')]:
        if os.path.isdir(d) and not os.listdir(d):
            os.rmdir(d)
    yayin = [v for v in videolar if v['durum'] == 'yayinda']
    sitemap(kok, yayin)
    llms(kok, yayin)
    return len(esle)


# ---------------------------------------------------------------- komutlar
def k_kontrol(a):
    kat = katalog(KOK)
    for v in yukle(kat, taslak=True):
        print(f'{v["durum"]:8} {v["slug"]}  ({len(v["_kodlar"])} ürün sayfası)' + ''.join(f'\n           onay bekliyor: {x}' for x in v.get('onay_bekleyenler', [])))


def k_uret(a):
    kat = katalog(KOK)
    vs = yukle(kat)
    mb = sum(os.path.getsize(medya_yolu(v, v['medya'][k])) for v in vs if v['kaynak']['tur'] == 'dosya' for k in ('video', 'video_mobil')) / 1e6
    if mb > DEPO_SINIRI_MB:
        raise Hata(f'depodaki MP4 toplamı {mb:.0f} MB olacak (sınır {DEPO_SINIRI_MB} MB). Videoyu YouTube veya nesne deposu kaynağına taşıyın.')
    n = isle(KOK, vs, kat)
    print(f'video: {len(vs)} yayında, {n} ürün sayfasında gösteriliyor')


def k_onizleme(a):
    hedef = os.path.abspath(a.cikti)
    izin = os.path.join(KOK, 'test-out') + os.sep
    if not hedef.startswith(izin):
        raise Hata(f'önizleme çıktısı {izin} altında olmalı')
    kat = katalog(KOK)
    vs = yukle(kat, taslak=True)
    vercel = os.path.join(hedef, '.vercel')  # proje bağlantısı korunur
    sakla = None
    if os.path.isdir(hedef):
        if os.path.isdir(vercel):
            sakla = tempfile.mkdtemp()
            shutil.move(vercel, os.path.join(sakla, '.vercel'))
        shutil.rmtree(hedef)
    for f in subprocess.check_output(['git', 'ls-files', '-co', '--exclude-standard', '-z'], cwd=KOK).decode().split('\0'):
        if f and not re.match(r'(content|test|video|videolar)/', f) and os.path.isfile(os.path.join(KOK, f)):
            os.makedirs(os.path.dirname(os.path.join(hedef, f)), exist_ok=True)
            shutil.copyfile(os.path.join(KOK, f), os.path.join(hedef, f))
    if sakla:
        shutil.move(os.path.join(sakla, '.vercel'), vercel)
    n = isle(hedef, vs, kat)
    print(f'önizleme: {hedef}\n{len(vs)} video (taslaklar dahil), {n} ürün sayfası. Bu klasör git’e girmez; canlıya alınmaz.')


def k_onayla(a):
    f = os.path.join(TASLAK, a.slug + '.json')
    if not os.path.isfile(f):
        raise Hata(f'taslak bulunamadı: {f}')
    v = json.loads(oku(f))
    if v.get('onay_bekleyenler'):
        raise Hata('Önce şu maddeler giderilip kayıttaki "onay_bekleyenler" listesinden çıkarılmalı:\n- ' + '\n- '.join(v['onay_bekleyenler']))
    v['teknik_onay'] = {'onaylayan': a.onaylayan, 'tarih': bugun(), 'ozet': kaynak_ozeti(v)}
    v['yayin_tarihi'] = v.get('yayin_tarihi') or bugun()
    v['durum'] = 'yayinda'
    yaz(f, json.dumps(v, ensure_ascii=False, indent=2) + '\n')
    yaz(os.path.join(KAYIT, a.slug + '.json'), json.dumps(acik_kopya(v), ensure_ascii=False, indent=2) + '\n')
    print(f'{a.slug}: onay kaydedildi. Siteye işlemek için: python3 tools/video.py uret')


def indir(adres, sinir):
    with urllib.request.urlopen(urllib.request.Request(adres, headers={'User-Agent': 'koseisguvenligi-video'}), timeout=60) as r:
        b = r.read(sinir + 1)
    if len(b) > sinir:
        raise Hata(f'beklenenden büyük yanıt: {adres}')
    return b


def k_cek(a):
    """Panelde yayınlanan kayıtları kayitlar/ altına yazar. Elle eklenen (paneldışı) kayıtlara dokunmaz; hata olursa hiçbir dosya değişmez."""
    kok = a.adres.rstrip('/') + '/api/videolar/'
    try:
        c = json.loads(indir(kok, 20_000_000))
    except (OSError, ValueError) as e:
        raise Hata(f'panel kayıtları okunamadı: {e}')
    if c.get('bicim') != 1 or not isinstance(c.get('videolar'), list):
        raise Hata('panel yanıtının biçimi beklenenden farklı')
    simdiki = {os.path.basename(f)[:-5]: json.loads(oku(f)) for f in glob.glob(os.path.join(KAYIT, '*.json'))}
    paneldeki = {s for s, v in simdiki.items() if str(v.get('id', '')).startswith('panel-')}
    gelen, dosyalar = {}, []
    for v in c['videolar']:
        s = str(v.get('slug'))
        if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', s) or not re.fullmatch(r'panel-\d+', str(v.get('id'))):
            raise Hata(f'geçersiz kayıt: {s[:80]}')
        if s in simdiki and s not in paneldeki:
            raise Hata(f'{s}: bu adres panel dışında eklenmiş bir videoya ait')
        gelen[s] = v
        for k in ('kapak', 'kapak_kucuk', 'kapak_paylasim'):
            ad = str(v['medya'].get(k))
            m = re.fullmatch(r'[a-z0-9-]+\.([0-9a-f]{8})\.(webp|jpg)', ad)
            if not m:
                raise Hata(f'{s}: geçersiz kapak adı')
            if medya_yolu(v, ad):
                continue
            try:
                b = indir(f'{kok}?{urllib.parse.urlencode({"slug": s, "ad": ad})}', 1_000_000)
            except OSError as e:
                raise Hata(f'{s}: kapak indirilemedi: {e}')
            if hashlib.sha256(b).hexdigest()[:8] != m.group(1):
                raise Hata(f'{s}: kapak dosyası bozuk: {ad}')
            dosyalar.append((os.path.join(MEDYA, s, ad), b))
    giden = paneldeki - set(gelen)
    if len(giden) > 2 and len(giden) * 2 > len(paneldeki) and not a.toplu_kaldir:
        raise Hata(f'{len(paneldeki)} videodan {len(giden)} tanesi kaldırılacak; beklenmedik görünüyor. Doğruysa --toplu-kaldir ile çalıştırın.')
    for f, b in dosyalar:
        os.makedirs(os.path.dirname(f), exist_ok=True)
        with open(f, 'wb') as d:
            d.write(b)
    for s, v in gelen.items():
        yaz(os.path.join(KAYIT, s + '.json'), json.dumps(v, ensure_ascii=False, indent=2) + '\n')
    for s in giden:
        os.remove(os.path.join(KAYIT, s + '.json'))
    print(f'panelden {len(gelen)} yayındaki video alındı, {len(giden)} kaldırıldı')


def k_kaldir(a):
    f, t = os.path.join(KAYIT, a.slug + '.json'), os.path.join(TASLAK, a.slug + '.json')
    if not os.path.isfile(f):
        raise Hata(f'yayında böyle bir kayıt yok: {a.slug}')
    v = json.loads(oku(t if os.path.isfile(t) else f))
    v['durum'] = 'taslak'
    yaz(t, json.dumps(v, ensure_ascii=False, indent=2) + '\n')
    os.remove(f)
    print(f'{a.slug}: taslağa alındı. Siteden kaldırmak için: python3 tools/video.py uret')


def k_hazirla(a):
    try:
        from PIL import Image
    except ImportError:
        raise Hata('Pillow gerekli: python3 -m pip install --user pillow')
    if not os.path.isfile(a.video):
        raise Hata(f'video bulunamadı: {a.video}')
    if not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', a.slug):
        raise Hata('slug yalnızca a-z, 0-9 ve - içermeli')
    hedef = os.path.join(MEDYA, a.slug)
    os.makedirs(hedef, exist_ok=True)
    with tempfile.TemporaryDirectory() as t:
        arac = os.path.join(t, 'vh')
        subprocess.run(['swiftc', '-O', '-suppress-warnings', os.path.join(KOK, 'tools/video_hazirla.swift'), '-o', arac], check=True)
        calis = lambda *x: subprocess.run([arac, *map(str, x)], check=True, capture_output=True, text=True).stdout
        b = json.loads(calis('bilgi', a.video))
        if b['video'] not in ('avc1', 'avc3'):
            raise Hata(f'video H.264 olmalı (bulunan: {b["video"]}); diğer biçimler her tarayıcıda oynamaz')
        if a.kapak_sn >= b['sure']:
            raise Hata('kapak saniyesi video süresinden büyük')
        calis('kopya', a.video, f'{t}/b.mp4') if b['yukseklik'] <= 1080 and b['kbps'] <= 4000 else calis('kucult', a.video, f'{t}/b.mp4', min(1080, b['yukseklik']), 2500)
        calis('kucult', a.video, f'{t}/m.mp4', min(720, b['yukseklik']), a.mobil_kbps)
        calis('kare', a.video, f'{t}/k.png', a.kapak_sn)
        im = Image.open(f'{t}/k.png').convert('RGB')
        for ad, en, tur, kal in (('k.webp', 1280, 'WEBP', 82), ('kk.webp', 640, 'WEBP', 80), ('p.jpg', 1280, 'JPEG', 84)):
            boy = round(im.height * en / im.width)
            im.resize((en, boy), Image.LANCZOS).save(f'{t}/{ad}', tur, quality=kal, **({'method': 6} if tur == 'WEBP' else {'optimize': True, 'progressive': True}))
        medya = {'ozgun_ad': os.path.basename(a.video), 'ozgun_sha256': sha(a.video), 'sure': round(b['sure'], 2), 'genislik': b['genislik'], 'yukseklik': b['yukseklik'], 'ses': bool(b['ses']), 'kapak_saniye': a.kapak_sn}
        # adlarda içerik özeti var: dosya değişince adres de değişir, uzun süreli önbellek güvenlidir
        for anahtar, ad, sonek in (('video', 'b.mp4', '1080.{}.mp4'), ('video_mobil', 'm.mp4', '720.{}.mp4'), ('kapak', 'k.webp', 'kapak-1280.{}.webp'), ('kapak_kucuk', 'kk.webp', 'kapak-640.{}.webp'), ('kapak_paylasim', 'p.jpg', 'kapak-paylasim.{}.jpg')):
            medya[anahtar] = sonek.format(sha(f'{t}/{ad}')[:8])
            shutil.copyfile(f'{t}/{ad}', os.path.join(hedef, medya[anahtar]))
    f = os.path.join(TASLAK, a.slug + '.json')
    eski = next((x for x in (f, os.path.join(KAYIT, a.slug + '.json')) if os.path.isfile(x)), None)
    if eski:
        v = json.loads(oku(eski))
        degisti = v.get('medya', {}).get('ozgun_sha256') != medya['ozgun_sha256']
        v['medya'] = medya
        if degisti:
            v['teknik_onay'], v['durum'] = None, 'taslak'
            print('Video dosyası değişti: teknik onay sıfırlandı, kayıt taslağa alındı.')
    else:
        v = {'id': a.slug, 'durum': 'taslak', 'baslik': '', 'slug': a.slug, 'model': '', 'seo_baslik': '', 'seo_aciklama': '', 'ozet': '', 'kart_metni': '', 'kategori': '', 'urunler': [], 'renk_varyantlari': False, 'ilgili_urunler': [],
             'kaynak': {'tur': 'dosya'}, 'medya': medya, 'dil': 'tr', 'yayin_tarihi': None, 'temsili_animasyon': False, 'ana_sayfada': True, 'anlatim': [], 'adimlar': [], 'guvenlik_notlari': [], 'kullanim_alanlari': [], 'sss': [], 'ilgili_videolar': [],
             'onay_bekleyenler': ['Teknik içerik iş güvenliği uzmanınca onaylanacak'], 'teknik_onay': None}
        print('Yeni taslak kayıt oluşturuldu; metin alanlarını doldurun.')
    yaz(f, json.dumps(v, ensure_ascii=False, indent=2) + '\n')
    for x in (medya[k] for k in ('video', 'video_mobil', 'kapak', 'kapak_kucuk', 'kapak_paylasim')):
        print(f'  {os.path.getsize(os.path.join(hedef, x)) / 1024:8.0f} KB  {x}')
    print('Kayıt:', os.path.relpath(f, KOK))


def main():
    p = argparse.ArgumentParser(description='Video Merkezi üreticisi')
    s = p.add_subparsers(dest='komut', required=True)
    s.add_parser('kontrol').set_defaults(f=k_kontrol)
    s.add_parser('uret').set_defaults(f=k_uret)
    x = s.add_parser('onizleme'); x.add_argument('--cikti', default=os.path.join(KOK, 'test-out/onizleme')); x.set_defaults(f=k_onizleme)
    x = s.add_parser('onayla'); x.add_argument('slug'); x.add_argument('--onaylayan', required=True); x.set_defaults(f=k_onayla)
    x = s.add_parser('cek'); x.add_argument('adres', nargs='?', default=SITE); x.add_argument('--toplu-kaldir', action='store_true'); x.set_defaults(f=k_cek)
    x = s.add_parser('yayindan-kaldir'); x.add_argument('slug'); x.set_defaults(f=k_kaldir)
    x = s.add_parser('hazirla'); x.add_argument('video'); x.add_argument('--slug', required=True); x.add_argument('--kapak-sn', type=float, default=1.0); x.add_argument('--mobil-kbps', type=int, default=850); x.set_defaults(f=k_hazirla)
    a = p.parse_args()
    try:
        a.f(a)
    except Hata as e:
        print(f'HATA: {e}', file=sys.stderr)
        sys.exit(1)
    except subprocess.CalledProcessError as e:
        print(f'HATA: {e.stderr or e}', file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
