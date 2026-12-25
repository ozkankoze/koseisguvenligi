#!/usr/bin/env python3
"""Yönetim paneli için katalog verisini mevcut ürün sayfalarından üretir.

Kaynak: urun/<kod>/index.html (yayındaki sayfalar). Çıktı: yonetim/data/katalog.json
Ürün verisi elle yeniden girilmez; site güncellendiğinde bu betik tekrar çalıştırılır.
"""
import glob, html, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CODE_RE = re.compile(r'\bBD-[A-Z0-9][A-Z0-9-]*[A-Z0-9]\b')

def txt(s):
    s = re.sub(r'<span class="note">.*?</span>', '', s, flags=re.S)
    s = re.sub(r'<[^>]+>', '', s)
    return re.sub(r'\s+', ' ', html.unescape(s)).strip()

def variants_of(base, spec_variants, desc):
    out = []
    def push(c):
        c = c.strip().upper()
        if c and c != base and c not in out and re.match(r'BD-[A-Z]', c):
            out.append(c)
    if '/' in base:  # BD-K45/K46 -> BD-K45, BD-K46
        head, *rest = base.split('/')
        push(head)
        prefix = re.match(r'(BD-[A-Z]+)', head)
        for r in rest:
            if r.startswith('BD-'):
                push(r)
            elif re.match(r'^[A-Z]+\d', r):
                push('BD-' + r)
            elif prefix:  # BD-F41/44 -> BD-F44
                push(prefix.group(1) + r)
    for c in CODE_RE.findall(spec_variants or ''):
        push(c)
    stem = base.split('/')[0].replace('-SERISI', '')
    for c in CODE_RE.findall(desc or ''):
        if c.startswith(stem) and c != stem:
            push(c)
    return out

def main():
    items = []
    for p in sorted(glob.glob(os.path.join(ROOT, 'urun', '*', 'index.html'))):
        h = open(p, encoding='utf-8').read()
        slug = os.path.basename(os.path.dirname(p))
        rows = re.findall(r'<tr><th scope="row">(.*?)</th><td>(.*?)</td></tr>', h, re.S)
        spec = [(txt(k), txt(v)) for k, v in rows]
        d = dict(spec)
        code = d.get('Ürün kodu') or slug.upper()
        m = re.search(r'<a class="lnk" href="/([^/"]+)/">', dict(rows).get('Kategori', ''))
        img = re.search(r'<img src="(/urunler/[^"]+)"[^>]*fetchpriority="high"', h)
        if not img:
            img = re.search(r'<img src="(/urunler/[^"]+)"', h)
        name = txt((re.search(r'<h1>(.*?)</h1>', h, re.S) or [None, ''])[1])
        desc = txt((re.search(r'class="lead2">(.*?)</p>', h, re.S) or [None, ''])[1])
        specs = [{'k': k, 'v': v} for k, v in spec if k not in ('Ürün kodu', 'Kategori', 'Kod varyantları')]
        items.append({
            'code': code,
            'slug': slug,
            'name': name,
            'desc': desc,
            'img': img.group(1) if img else '',
            'cat': d.get('Kategori', ''),
            'catSlug': m.group(1) if m else '',
            'type': d.get('Ürün tipi', ''),
            'specs': specs,
            'variants': variants_of(code, d.get('Kod varyantları', ''), desc),
            'url': f'/urun/{slug}/',
        })
    codes = {i['code'] for i in items}
    for i in items:  # ayrı sayfası olan kodu varyant olarak tekrar etme
        i['variants'] = [v for v in i['variants'] if v not in codes]
    out = os.path.join(ROOT, 'yonetim', 'data', 'katalog.json')
    json.dump({'count': len(items), 'items': items}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(len(items), 'ürün,', sum(len(i['variants']) for i in items), 'varyant kodu ->', os.path.relpath(out, ROOT))
    if len(items) < 300:
        sys.exit('Beklenenden az ürün bulundu')

if __name__ == '__main__':
    main()
