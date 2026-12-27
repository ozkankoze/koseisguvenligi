#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Resmî sosyal hesapları tüm site sayfalarına işler: alt bilgi bağlantısı ve Organization "sameAs" verisi.

  python3 tools/marka.py            eksik sayfaları günceller (tekrar çalıştırılabilir)
  python3 tools/marka.py --kontrol  yalnızca denetler; eksik sayfa varsa hata kodu döner

Yalnızca düz bağlantı eklenir: YouTube'dan betik, çerez ya da görsel yüklenmez.
"""
import glob, os, re, sys

KOK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
YOUTUBE = 'https://www.youtube.com/@koseisguvenligi'
SAME_AS = [YOUTUBE]
ORG = '{"@type": "Organization", "@id": "https://www.koseisguvenligi.com/#org",'
POSTA = '<li><a href="mailto:info@koseisguvenligi.com">info@koseisguvenligi.com</a></li>'
ALT = f'<li><a href="{YOUTUBE}" rel="me noopener">YouTube kanalımız</a></li>'


def isle(h):
    veri = ' "sameAs": [' + ', '.join(f'"{u}"' for u in SAME_AS) + '],'
    h = re.sub(re.escape(ORG) + r'(?: "sameAs": \[[^\]]*\],)?', lambda m: ORG + veri, h)
    i = h.find('<footer class="site">')
    if i >= 0 and ALT not in h[i:]:
        h = h[:i] + h[i:].replace(POSTA, POSTA + ALT, 1)
    return h


def main():
    degisen = []
    for f in sorted(glob.glob(os.path.join(KOK, '**/*.html'), recursive=True)):
        yol = os.path.relpath(f, KOK).replace(os.sep, '/')
        if re.match(r'(yonetim|node_modules|test-out|test|content)/', yol):
            continue
        with open(f, encoding='utf-8', newline='') as d:
            h = d.read()
        y = isle(h)
        if y != h:
            degisen.append(yol)
            if '--kontrol' not in sys.argv:
                with open(f, 'w', encoding='utf-8', newline='') as d:
                    d.write(y)
    print(f'{len(degisen)} sayfa ' + ('eksik' if '--kontrol' in sys.argv else 'güncellendi'))
    sys.exit(1 if degisen and '--kontrol' in sys.argv else 0)


if __name__ == '__main__':
    main()
