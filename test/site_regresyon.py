"""Mevcut sitenin yönetim paneli eklendikten sonra bozulmadığını kontrol eder (yerel sunucuda)."""
import asyncio, sys, subprocess, json
from playwright.async_api import async_playwright
BASE = sys.argv[1]
SAYFALAR = ['/', '/katalog/', '/urun/bd-d01/', '/emniyet-asma-kilitler/', '/ucretsiz-araclar/', '/loto-proseduru-olustur/', '/blog/', '/iletisim/']
async def main():
    sonuc = []
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(viewport={'width': 1280, 'height': 900})
        hata = []; pg.on('pageerror', lambda e: hata.append(str(e)))
        pg.on('console', lambda m: hata.append(m.text) if m.type == 'error' else None)
        for s in SAYFALAR:
            r = await pg.goto(BASE + s); await pg.wait_for_timeout(500)
            canonical = await pg.locator('link[rel=canonical]').get_attribute('href') if await pg.locator('link[rel=canonical]').count() else None
            sonuc.append((f'{s} açılıyor (HTTP {r.status})', r.status == 200))
            sonuc.append((f'{s} yönetim paneline bağlantı içermiyor', '/yonetim' not in await pg.content()))
        # teklif sepeti
        await pg.goto(BASE + '/urun/bd-d01/'); await pg.wait_for_timeout(400)
        await pg.click('button.add >> nth=0'); await pg.wait_for_timeout(400)
        sepet = await pg.evaluate("Object.keys(localStorage).map(k=>localStorage.getItem(k)).join('')")
        sonuc.append(('Teklif sepeti ürün ekliyor', 'BD-D01' in sepet))
        sonuc.append(('Konsol hatası yok', not hata))
        await b.close()
    for a, o in sonuc: print(('GEÇTİ ' if o else 'KALDI ') + a)
    sys.exit(0 if all(o for _, o in sonuc) else 1)
asyncio.run(main())
