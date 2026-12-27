# -*- coding: utf-8 -*-
"""Köse İş Güvenliği blog üreticisi.

Kullanım (repo kökünden):  python3 tools/blog.py
- content/blog/posts/*.json dosyalarındaki yazıları /blog/<slug>/index.html olarak üretir
- /blog/index.html listesini, sitemap.xml ve llms.txt blog bölümünü günceller
- Yayın tarihi (date) bugünden ileri olan yazılar üretilmez
- Doğrulama: iç bağlantılar mevcut olmalı, meta ≤160, başlık ≤70, ≥1100 kelime, ≥3 SSS, ≥2 kaynak
Hata varsa çıkış kodu 1 ile durur; hiçbir dosya yazılmaz.
"""
import json, re, os, sys, glob, html, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = 'https://www.koseisguvenligi.com'
BRAND = 'Köse İş Güvenliği'
E = html.escape
TODAY = os.environ.get('BLOG_TODAY') or datetime.date.today().isoformat()
AYLAR = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]


def trdate(d):
    y, m, g = d.split('-')
    return f'{int(g)} {AYLAR[int(m) - 1]} {y}'


def exists(href):
    p = href.split('#')[0].split('?')[0]
    if not p.startswith('/'):
        return True
    f = os.path.join(ROOT, p.lstrip('/'))
    return os.path.isfile(f) or os.path.isfile(os.path.join(f, 'index.html'))


def words(h):
    return len(re.sub(r'<[^>]+>', ' ', h).split())


def load_posts():
    posts = []
    for f in sorted(glob.glob(os.path.join(ROOT, 'content/blog/posts/*.json'))):
        p = json.load(open(f, encoding='utf-8'))
        p['_file'] = os.path.basename(f)
        posts.append(p)
    return posts


def validate(p, slugs):
    err = []
    for k in ('slug', 'title', 'h1', 'meta', 'date', 'lead', 'body', 'faq', 'sources', 'image', 'keyword'):
        if not p.get(k):
            err.append(f'{k} eksik')
    if err:
        return err
    if not re.fullmatch(r'[a-z0-9-]+', p['slug']):
        err.append('slug yalnızca a-z 0-9 - içermeli')
    if len(p['title']) > 70:
        err.append(f'title {len(p["title"])} > 70')
    if not (110 <= len(p['meta']) <= 160):
        err.append(f'meta uzunluğu {len(p["meta"])} (110–160 olmalı)')
    n = words(p['body'])
    if n < 1100:
        err.append(f'gövde {n} kelime (<1100)')
    if len(p['faq']) < 3:
        err.append('en az 3 SSS gerekli')
    if len(p['sources']) < 2:
        err.append('en az 2 kaynak gerekli')
    if not os.path.isfile(os.path.join(ROOT, 'urunler', p['image'] + '.webp')):
        err.append(f'görsel yok: urunler/{p["image"]}.webp')
    hrefs = re.findall(r'href="([^"]+)"', p['body'] + ''.join(a for _, a in p['faq']))
    for h in hrefs:
        if h.startswith('/blog/'):
            s = h.split('/')[2]
            if s not in slugs:
                err.append(f'blog bağlantısı yok: {h}')
        elif h.startswith('/') and not exists(h):
            err.append(f'kırık iç bağlantı: {h}')
    if not any(h.startswith('/urun/') or h in ('/katalog/',) or h.rstrip('/').count('/') == 1 for h in hrefs if h.startswith('/')):
        err.append('en az bir kategori/ürün/katalog bağlantısı gerekli')
    if re.search(r'<(script|style|iframe)', p['body'], re.I):
        err.append('gövdede script/style/iframe yasak')
    if re.search(r'<h1', p['body'], re.I):
        err.append('gövdede h1 olmamalı')
    return err


def template():
    t = open(os.path.join(ROOT, 'rehber/index.html'), encoding='utf-8').read()
    t = t.replace(' aria-current="page"', '')
    t = t.replace('<a href="/blog/">Blog</a>', '<a href="/blog/" aria-current="page">Blog</a>')
    head, rest = t.split('<main id="icerik">', 1)
    _, tail = rest.split('</main>', 1)
    return head, tail


def set_head(head, title, desc, url, img, og_type, ld):
    head = re.sub(r'<title>.*?</title>', f'<title>{E(title)}</title>', head, flags=re.S)
    head = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{E(desc)}">', head)
    head = re.sub(r'<link rel="canonical" href="[^"]*">', f'<link rel="canonical" href="{url}">', head)
    head = re.sub(r'<meta property="og:type" content="[^"]*">', f'<meta property="og:type" content="{og_type}">', head)
    head = re.sub(r'<meta property="og:title" content="[^"]*">', f'<meta property="og:title" content="{E(title)}">', head)
    head = re.sub(r'<meta property="og:description" content="[^"]*">', f'<meta property="og:description" content="{E(desc)}">', head)
    head = re.sub(r'<meta property="og:url" content="[^"]*">', f'<meta property="og:url" content="{url}">', head)
    head = re.sub(r'<meta property="og:image" content="[^"]*">', f'<meta property="og:image" content="{SITE}{img}">', head)
    head = re.sub(r'<script type="application/ld\+json">.*?</script>', lambda m: '<script type="application/ld+json">' + json.dumps(ld, ensure_ascii=False).replace('<', '\\u003c') + '</script>', head, flags=re.S)
    return head


ORG = {"@type": "Organization", "@id": SITE + "/#org", "name": BRAND, "url": SITE + "/", "logo": SITE + "/img/kose-is-guvenligi.png", "sameAs": ["https://www.youtube.com/@koseisguvenligi"]}


def crumbs(items):
    h = '<nav class="crumb" aria-label="Sayfa yolu">' + ''.join(
        (f'<span aria-current="page">{E(n)}</span>' if i == len(items) - 1 else f'<a href="{u}">{E(n)}</a><span aria-hidden="true">›</span>')
        for i, (n, u) in enumerate(items)) + '</nav>'
    ld = {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": i + 1, "name": n, "item": SITE + u} for i, (n, u) in enumerate(items)]}
    return h, ld


def toc_and_ids(body):
    toc = []
    def rep(m):
        txt = re.sub('<[^>]+>', '', m.group(2))
        a = re.sub(r'[^a-z0-9]+', '-', txt.lower().translate(str.maketrans('çğıöşüâî', 'cgiosuai'))).strip('-')[:60]
        toc.append((a, txt))
        return f'<h2 id="{a}"{m.group(1)}>{m.group(2)}</h2>'
    body = re.sub(r'<h2([^>]*)>(.*?)</h2>', rep, body, flags=re.S)
    return body, toc


def card(p):
    return (f'<a class="gcard" href="/blog/{p["slug"]}/"><img src="/urunler/{p["image"]}.webp" alt="" width="480" height="480" loading="lazy">'
            f'<span><small><time datetime="{p["date"]}">{trdate(p["date"])}</time></small><b>{E(p["h1"])}</b><small>{E(p["meta"][:100])}…</small></span></a>')


def build():
    posts = load_posts()
    live = [p for p in posts if p.get('date', '9999') <= TODAY]
    slugs = {p['slug'] for p in live}
    errors = {}
    for p in live:
        e = validate(p, slugs)
        if e:
            errors[p['_file']] = e
    if len({p['slug'] for p in live}) != len(live):
        errors['_'] = ['tekrarlanan slug']
    if errors:
        print(json.dumps(errors, ensure_ascii=False, indent=1))
        sys.exit(1)
    live.sort(key=lambda p: p['date'], reverse=True)
    head0, tail = template()
    out = {}
    for i, p in enumerate(live):
        url = f'{SITE}/blog/{p["slug"]}/'
        upd = p.get('updated', p['date'])
        body, toc = toc_and_ids(p['body'])
        ch, cld = crumbs([('Ana sayfa', '/'), ('Blog', '/blog/'), (p['h1'], f'/blog/{p["slug"]}/')])
        faq = ''.join(f'<details class="q"{" open" if k == 0 else ""}><summary>{E(q)}</summary><p>{a}</p></details>' for k, (q, a) in enumerate(p['faq']))
        src = '<p class="src">Kaynaklar: ' + '; '.join(f'<a href="{E(u)}" rel="noopener">{E(n)}</a>' for n, u in p['sources']) + '. Bu yazı genel bilgilendirme amaçlıdır; tesisinize özgü uygulamalar için iş güvenliği uzmanınıza danışın.</p>'
        others = [o for o in live if o['slug'] != p['slug']][:3]
        rel = ''.join(card(o) for o in others)
        article = f'''<section class="phead"><div class="wrap">{ch}<h1>{E(p["h1"])}</h1><p>{E(p["lead"])}</p><p class="byline">Hazırlayan: {BRAND} · Yayın: <time datetime="{p["date"]}">{trdate(p["date"])}</time>{f' · Son güncelleme: <time datetime="{upd}">{trdate(upd)}</time>' if upd != p["date"] else ''}</p></div></section>
<section class="band"><div class="wrap art-wrap"><article class="art">{f'<div class="answer"><b>Kısa cevap</b><p>{p["answer"]}</p></div>' if p.get("answer") else ''}{body}<h2 id="sss">Sık sorulan sorular</h2>{faq}
<p style="margin-top:28px;display:flex;flex-wrap:wrap;gap:10px"><a class="btn red" href="/katalog/">Kataloğu incele</a><button class="btn ln" type="button" data-open>Teklif sepetini aç</button></p>{src}</article>
<aside class="toc" aria-label="İçindekiler"><b>İçindekiler</b>{''.join(f'<a href="#{a}">{E(t)}</a>' for a, t in toc)}<a href="#sss">Sık sorulan sorular</a><hr style="border:0;border-top:1px solid var(--line);width:100%"><a class="lnk" href="/loto-proseduru-olustur/">Ücretsiz prosedür oluşturucu →</a><a class="lnk" href="/katalog/#urun-secici">Ürün seçici →</a></aside></div></section>
{f'<section class="band alt"><div class="wrap"><div class="sec-h"><h2>Diğer yazılar</h2><a class="lnk" href="/blog/">Tüm yazılar →</a></div><div class="glist">{rel}</div></div></section>' if rel else ''}'''
        ld = {"@context": "https://schema.org", "@graph": [ORG, cld,
              {"@type": "BlogPosting", "headline": p['h1'], "description": p['meta'], "image": f"{SITE}/urunler/{p['image']}.webp", "datePublished": p['date'], "dateModified": upd,
               "author": {"@id": SITE + "/#org"}, "publisher": {"@id": SITE + "/#org"}, "mainEntityOfPage": url, "inLanguage": "tr-TR", "keywords": p['keyword'], "wordCount": words(p['body'])},
              {"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": re.sub('<[^>]+>', '', a)}} for q, a in p['faq']]}]}
        head = set_head(head0, f'{p["title"]} | {BRAND}', p['meta'], url, f'/urunler/{p["image"]}.webp', 'article', ld)
        out[f'blog/{p["slug"]}/index.html'] = head + '<main id="icerik">\n' + article + '\n</main>' + tail
    # blog dizini
    ch, cld = crumbs([('Ana sayfa', '/'), ('Blog', '/blog/')])
    lst = ''.join(card(p) for p in live) or '<p>Yakında.</p>'
    idx = f'''<section class="phead"><div class="wrap">{ch}<h1>EKED / LOTO blog</h1><p>Kilitleme etiketleme (EKED / LOTO) uygulamaları, ekipman seçimi ve bakım güvenliği üzerine yazılar.</p></div></section>
<section class="band"><div class="wrap"><div class="glist">{lst}</div><p class="note" style="margin-top:20px">Temel bilgiler için <a class="lnk" href="/rehber/">EKED / LOTO rehberine</a> bakın.</p></div></section>'''
    ld = {"@context": "https://schema.org", "@graph": [ORG, cld, {"@type": "Blog", "name": f"{BRAND} Blog", "url": f"{SITE}/blog/", "inLanguage": "tr-TR",
          "blogPost": [{"@type": "BlogPosting", "headline": p['h1'], "url": f"{SITE}/blog/{p['slug']}/", "datePublished": p['date']} for p in live]}]}
    head = set_head(head0, f'EKED / LOTO Blog: Kilitleme Etiketleme Yazıları | {BRAND}', 'EKED / LOTO blogu: kilitleme etiketleme uygulamaları, emniyet kilidi, şalter ve vana kilidi seçimi, prosedür ve denetim üzerine güncel yazılar.', f'{SITE}/blog/', '/img/kose-is-guvenligi.png', 'website', ld)
    out['blog/index.html'] = head + '<main id="icerik">\n' + idx + '\n</main>' + tail
    # yaz
    for f, c in out.items():
        os.makedirs(os.path.join(ROOT, os.path.dirname(f)), exist_ok=True)
        open(os.path.join(ROOT, f), 'w', encoding='utf-8').write(c)
    # sitemap
    smf = os.path.join(ROOT, 'sitemap.xml')
    sm = open(smf, encoding='utf-8').read()
    sm = re.sub(r'<url><loc>' + re.escape(SITE) + r'/blog/[^<]*</loc>.*?</url>\n', '', sm)
    newest = live[0]['date'] if live else TODAY
    add = f'<url><loc>{SITE}/blog/</loc><lastmod>{newest}</lastmod><changefreq>daily</changefreq><priority>0.7</priority></url>\n' + ''.join(
        f'<url><loc>{SITE}/blog/{p["slug"]}/</loc><lastmod>{p.get("updated", p["date"])}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>\n' for p in live)
    sm = sm.replace('</urlset>', add + '</urlset>')
    open(smf, 'w', encoding='utf-8').write(sm)
    # llms.txt
    lf = os.path.join(ROOT, 'llms.txt')
    if os.path.isfile(lf):
        l = open(lf, encoding='utf-8').read()
        l = re.sub(r'\n## Blog\n(?:- .*\n)*', '\n', l)
        l = l.rstrip('\n') + '\n\n## Blog\n' + ''.join(f'- [{p["h1"]}]({SITE}/blog/{p["slug"]}/)\n' for p in live[:40])
        open(lf, 'w', encoding='utf-8').write(l)
    # yayınlanmamış blog klasörlerini temizle
    keep = {p['slug'] for p in live}
    bdir = os.path.join(ROOT, 'blog')
    for d in os.listdir(bdir):
        if os.path.isdir(os.path.join(bdir, d)) and d not in keep:
            import shutil
            shutil.rmtree(os.path.join(bdir, d))
    print(f'blog: {len(live)} yazı üretildi; sitemap ve llms.txt güncellendi')


if __name__ == '__main__':
    build()
