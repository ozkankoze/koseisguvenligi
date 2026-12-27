"""Video Merkezi tarayıcı testleri (önizleme sunucusunda).
Kullanım: python3 tools/video.py onizleme && node test-out/onizleme/tools/dev-server.mjs 8931
          python3 test/video_e2e.py http://localhost:8931
Gerçek Chrome (H.264) ve WebKit (iPhone benzetimi) kullanır; dış istekler engellenir."""
import asyncio, re, sys
from playwright.async_api import async_playwright
B = sys.argv[1].rstrip('/')
D = '/videolar/bd-g01-emniyet-asma-kilidi-kullanimi/'
SON = []
def k(ad, ok, ek=''): SON.append(bool(ok)); print(('GEÇTİ ' if ok else 'KALDI ') + ad + (f' [{ek}]' if ek != '' and not ok else ''))

# 'Button failed to load': WebKit'in kendi oynatıcı simgeleri; sade bir <video> sayfasında da çıkar
async def sayfa(b, **o):
    c = await b.new_context(**o); await c.add_init_script("localStorage.getItem('koseCerez')||localStorage.setItem('koseCerez','0')")
    dis = []
    async def yon(r):
        if r.request.url.startswith((B, 'blob:', 'data:')): await r.continue_()
        else: dis.append(r.request.url); await r.abort()
    await c.route('**/*', yon); pg = await c.new_page(); pg.hata, pg.mp4, pg.dis = [], [], dis
    pg.on('pageerror', lambda e: pg.hata.append(str(e)))
    pg.on('console', lambda m: pg.hata.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text and not m.text.startswith('Button failed to load') and 'googletagmanager' not in m.text + str(m.location) else None)
    pg.on('request', lambda r: pg.mp4.append(r.url) if '.mp4' in r.url else None)
    return pg
SURE = "document.querySelector('.vp video').currentTime"
async def oynuyor(pg):
    try: await pg.wait_for_function(SURE + '>0.4', timeout=8000); return True
    except Exception: return False

async def oynatici(b):
    pg = await sayfa(b, viewport={'width': 1280, 'height': 900}); await pg.goto(B + D, wait_until='load'); await pg.wait_for_timeout(600)
    k('detay: sayfa açılınca video dosyası inmiyor', not pg.mp4, pg.mp4)
    k('detay: tek H1', await pg.locator('h1').count() == 1)
    await pg.locator('.vp-play').focus(); await pg.keyboard.press('Enter')
    k('Chrome: klavyeyle oynatma', await oynuyor(pg))
    k('masaüstünde 1080p dosya', pg.mp4 and '1080.' in pg.mp4[0], pg.mp4)
    k('oynatınca yerleşik kontroller görünür', await pg.evaluate("document.querySelector('.vp video').controls&&document.querySelector('.vp-play').hidden"))
    k('gerçek süre 29 sn', abs(await pg.evaluate("document.querySelector('.vp video').duration") - 29.17) < .2)
    await pg.locator('button[data-t="17.8"]').click(); await pg.wait_for_timeout(900)
    t = await pg.evaluate(SURE); k('adım düğmesi ilgili ana atlıyor', 17.7 < t < 21, t)
    # Playwright'ın açtığı Chrome tam ekranı boş sayfada bile reddeder; burada engellenmediği, WebKit'te ise gerçekten açıldığı denetlenir
    k('tam ekran engellenmemiş', await pg.evaluate("document.fullscreenEnabled&&!document.querySelector('.vp video').controlsList.contains('nofullscreen')"))
    k('detay: konsol hatası yok', not pg.hata, pg.hata)
    k('detay: yalnızca mevcut Google etiketi dışarı istek yapıyor', all('googletagmanager.com' in u for u in pg.dis), pg.dis)
    await pg.context.close()

async def hata(b):
    pg = await sayfa(b, viewport={'width': 1280, 'height': 900}); await pg.context.route('**/*.mp4', lambda r: r.abort()); await pg.goto(B + D)
    await pg.click('.vp-play')
    try: await pg.wait_for_selector('.vp-err:not([hidden])', timeout=8000); ok = True
    except Exception: ok = False
    k('video yüklenemeyince hata iletisi', ok and 'Video yüklenemedi' in await pg.inner_text('.vp-err'))
    await pg.context.unroute('**/*.mp4'); await pg.click('[data-tekrar]'); k('Yeniden dene çalışıyor', await oynuyor(pg)); await pg.context.close()

async def mobil(p, b):
    pg = await sayfa(b, **{**p.devices['iPhone 13']}); await pg.goto(B + D); await pg.wait_for_timeout(500)
    k('mobil: açılışta video inmiyor', not pg.mp4)
    await pg.tap('.vp-play'); k('WebKit (iPhone): dokununca oynuyor', await oynuyor(pg))
    k('mobilde 720p dosya', pg.mp4 and all('720.' in u for u in pg.mp4), pg.mp4)
    k('mobil: konsol hatası yok', not pg.hata, pg.hata)
    await pg.tap('#mnavBtn'); k('mobil menüde Video Merkezi', await pg.locator('#mainnav.open >> text=Video Merkezi').is_visible()); await pg.context.close()

async def tam_ekran(b):
    pg = await sayfa(b, viewport={'width': 1280, 'height': 900}); await pg.goto(B + D); await pg.wait_for_timeout(400)
    await pg.click('.vp-play'); await pg.wait_for_timeout(700); r = await pg.locator('.vp video').bounding_box()
    await pg.mouse.move(r['x'] + 200, r['y'] + 200); await pg.wait_for_timeout(300); await pg.mouse.click(r['x'] + 29, r['y'] + 21)  # Safari'nin tam ekran düğmesi
    try: await pg.wait_for_function("document.querySelector('.vp video').webkitDisplayingFullscreen", timeout=4000); ok = True
    except Exception: ok = False
    k('WebKit: tam ekran açılıyor', ok); await pg.context.close()

async def urun(b):
    for u, v in (('bd-g01-red', 'BD-G01-RED'), ('bd-g05-blk', 'BD-G05-BLK')):
        pg = await sayfa(b, viewport={'width': 1280, 'height': 900}); await pg.goto(f'{B}/urun/{u}/'); await pg.wait_for_timeout(300)
        k(f'{v}: canonical korunuyor', await pg.get_attribute('link[rel=canonical]', 'href') == f'https://www.koseisguvenligi.com/urun/{u}/')
        k(f'{v}: kapak yalnızca yaklaşınca yükleniyor', not await pg.evaluate("document.querySelector('#urun-videosu video').poster"))
        await pg.locator('#urun-videosu').scroll_into_view_if_needed(); await pg.wait_for_timeout(400)
        await pg.click('#urun-videosu .vp-play'); k(f'{v}: video ürün sayfasında oynuyor', await oynuyor(pg))
        await pg.fill('#q1', '3'); await pg.click('.buy .add')
        s = await pg.evaluate("JSON.parse(localStorage.koseSepet)"); k(f'{v}: sepete 3 adet', s and s[0]['code'] == v and s[0]['q'] == 3, s)
        k(f'{v}: konsol hatası yok', not pg.hata, pg.hata); await pg.context.close()
    pg = await sayfa(b); await pg.goto(B + '/urun/bd-d01/'); k('videosu olmayan üründe bölüm yok', not await pg.locator('#urun-videosu').count()); await pg.context.close()

async def sepet(b):
    pg = await sayfa(b, viewport={'width': 1280, 'height': 900}); await pg.goto(B + D)
    await pg.click('.vbuy .add'); await pg.locator('article.fam').nth(1).locator('.sws button').nth(2).click(); await pg.locator('article.fam').nth(1).locator('.add').click()
    s = [i['code'] for i in await pg.evaluate("JSON.parse(localStorage.koseSepet)")]; k('detay: Teklife ekle ve renk seçimi', s == ['BD-G01-RED', 'BD-G13-BLUE'], s)
    await pg.click('#cartBtn'); await pg.fill('#fa', 'Deneme'); await pg.evaluate("document.getElementById('send').addEventListener('click',e=>e.preventDefault())"); await pg.click('#send')
    h = await pg.get_attribute('#send', 'href'); k('sepetten WhatsApp taslağı', h.startswith('https://wa.me/905422371283?text=') and 'BD-G13-BLUE' in h)
    w = await pg.get_attribute('.vbuy .wa2', 'href'); k('WhatsApp teknik destek bağlantısı', w.startswith('https://wa.me/905422371283?text=') and 'BD-G01' in w); await pg.context.close()

async def merkez(b):
    pg = await sayfa(b, viewport={'width': 1280, 'height': 900}); await pg.goto(B + '/videolar/')
    gor = lambda: pg.locator('.vc:visible').count()
    for q, n in (('BD-G05', 1), ('bdg01', 1), ('emniyet asma', 1), ('EMNİYET ASMA KİLİTLERİ', 1), ('çelik çene', 1), ('vana', 0)):
        await pg.fill('#vq', q); await pg.wait_for_timeout(200); g = await gor(); k(f'arama "{q}" → {n}', g == n, g)
    k('sonuç yoksa ileti', await pg.locator('#vbos').is_visible()); await pg.click('#vtemizle'); k('aramayı temizle', await gor() == 1)
    await pg.click('.chip[data-f="emniyet-asma-kilitleri"]'); k('kategori filtresi ve adresi', await gor() == 1 and 'k=emniyet-asma-kilitleri' in pg.url)
    await pg.reload(); k('filtre adresten geri yükleniyor', await pg.get_attribute('.chip[data-f="emniyet-asma-kilitleri"]', 'aria-pressed') == 'true')
    k('merkez: konsol hatası yok', not pg.hata, pg.hata)
    await pg.goto(B + '/'); await pg.click('#videolar .more'); await pg.wait_for_url('**/videolar/'); k('ana sayfa → Tüm Videoları İncele', True)
    await pg.goto(B + '/'); k('ana sayfa: form ve hero yerinde', await pg.locator('.hx h1').count() == 1 and await pg.locator('#talep-yukle, #teklif form').count() > 0)
    k('ana sayfa: konsol hatası yok', not pg.hata, pg.hata); await pg.context.close()

async def baglanti(b):
    pg = await sayfa(b); kir, bak = [], {}
    for u in ('/', '/videolar/', D, '/urun/bd-g01-red/', '/urun/bd-g05-blk/'):
        await pg.goto(B + u)
        for h in await pg.evaluate("[...document.querySelectorAll('a[href],img[src],link[href],script[src],source[src],video[poster]')].map(e=>e.href||e.src||e.poster)"):
            if h.startswith(B): bak.setdefault(h, u)
        await pg.evaluate("1")
    async def bir(h):
        yol, _, cap = h.partition('#'); r = await pg.request.get(yol)
        if r.status != 200: kir.append((bak[h], h, r.status))
        elif cap and yol.endswith('/') and not re.search(rf'id="{re.escape(cap)}"', await r.text()) and cap != 'teklif-sepeti': kir.append((bak[h], h, 'çapa yok'))
    L = list(bak)
    for i in range(0, len(L), 20): await asyncio.gather(*(bir(h) for h in L[i:i + 20]))
    k(f'{len(L)} iç bağlantı ve dosya sağlam', not kir, kir); await pg.context.close()

async def main():
    async with async_playwright() as p:
        c, w = await asyncio.gather(p.chromium.launch(channel='chrome'), p.webkit.launch())
        r = await asyncio.gather(oynatici(c), hata(c), mobil(p, w), tam_ekran(w), urun(c), sepet(c), merkez(c), baglanti(c), return_exceptions=True)
        for x in r:
            if x: k(f'beklenmeyen hata: {type(x).__name__}: {str(x)[:300]}', False)
        await c.close(); await w.close()
    print(f'{sum(SON)}/{len(SON)} geçti'); sys.exit(0 if all(SON) else 1)
asyncio.run(main())
