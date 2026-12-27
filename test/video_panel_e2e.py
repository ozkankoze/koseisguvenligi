"""Video Yönetimi tarayıcı testi. Depo, YouTube ve GitHub sahtedir; veritabanı geçici olmalıdır.
SAHTE_PORT=8799 DATABASE_URL=postgres://… node --import ./test/sahte-servisler.mjs tools/dev-server.mjs 8787
python3 test/video_panel_e2e.py http://localhost:8787 eposta sifre ornek.mp4 test-out/video-panel"""
import asyncio, json, os, re, ssl, sys, tempfile, urllib.request
from playwright.async_api import async_playwright
B, EP, PW, MP4, CIK = sys.argv[1:6]; PORT = os.environ.get('SAHTE_PORT', '8799')
os.makedirs(CIK, exist_ok=True); SON = []
def k(ad, ok, ek=''): SON.append(bool(ok)); print(('GEÇTİ ' if ok else 'KALDI ') + ad + (f' [{ek}]' if ek != '' and not ok else ''), flush=True)
durum = lambda: json.load(urllib.request.urlopen(f'https://127.0.0.1:{PORT}/_durum', context=ssl._create_unverified_context(), timeout=10))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome', args=[f'--host-resolver-rules=MAP test.r2.cloudflarestorage.com:443 127.0.0.1:{PORT}']); c = await b.new_context(ignore_https_errors=True, viewport={'width': 1440, 'height': 900}, locale='tr-TR', timezone_id='Europe/Istanbul')
        dis = []
        async def yon(r):
            u = r.request.url
            if u.startswith((B, 'blob:', 'data:', 'https://test.r2.cloudflarestorage.com/')): await r.continue_()
            else: dis.append(u); await r.abort()
        await c.route('**/*', yon); pg = await c.new_page(); pg.set_default_timeout(8000); hata = []
        pg.on('pageerror', lambda e: hata.append(str(e))); pg.on('console', lambda m: hata.append(m.text) if m.type == 'error' and '401' not in m.text and '404' not in m.text else None)
        async def bekle(js, sn=10):  # panelin CSP'si wait_for_function'ı engeller
            for _ in range(int(sn * 10)):
                if await pg.evaluate(js): return
                await pg.wait_for_timeout(100)
            raise TimeoutError(js)
        al = lambda a: pg.locator(f'[data-alan="{a}"]')
        async def kaydet():
            await pg.click('[data-kaydet]'); await bekle("document.querySelector('[data-kaydet]').textContent.includes('Kaydedildi')")
        async def onayla():
            await pg.click('[data-onay]'); m = pg.locator('.modal'); await m.locator('input').nth(0).fill('Test Uzman'); await m.locator('input').nth(1).fill('A sınıfı uzman'); await m.locator('input[type=checkbox]').check(); await m.get_by_role('button', name='Onayı kaydet').click(); await pg.wait_for_selector('text=Uzman onayı: Test Uzman')

        await pg.goto(B + '/yonetim/'); await pg.fill('input[type=email]', EP); await pg.fill('input[type=password]', PW); await pg.click('button[type=submit]')
        await pg.click('nav >> text=Video Yönetimi'); await pg.wait_for_selector('h1:has-text("Video Yönetimi")'); await pg.click('text=Yeni video')
        # 1) YouTube kaydı
        await al('baslik').fill('BD-G01 Panel Denemesi Nasıl?'); k('adres başlıktan oluşur', await al('slug').input_value() == 'bd-g01-panel-denemesi-nasil')
        await al('kategori').select_option('emniyet-asma-kilitleri'); await al('ozet').fill('Kısa açıklama.')
        await al('youtube').fill('https://youtu.be/dQw4w9WgXcQ'); await pg.click('text=Doğrula'); await pg.wait_for_selector('text=Test videosu — Köse İş Güvenliği'); k('YouTube bağlantısı doğrulanır', True)
        await al('sure').fill('1:15'); await al('ses').select_option('sessiz')
        await pg.fill('#v-urun', 'bd-g01-red'); await pg.click('.opt[data-kod="BD-G01-RED"]'); await al('renk_varyantlari').check(); await pg.wait_for_selector('[data-aile]:has-text("BD-G08-PRP")'); k('renk varyantları listelenir', True)
        await al('anlatim_t').fill('Birinci paragraf.\n\nİkinci [rehber](/rehber/).'); await pg.click('text=Adım ekle'); await pg.fill('[aria-label="1. adım başlığı"]', 'Adım'); await pg.fill('[aria-label="1. adım açıklaması"]', 'Metin')
        await pg.click('text=Soru ekle'); await pg.fill('[aria-label="1. soru"]', 'Soru?'); await pg.fill('[aria-label="1. yanıt"]', 'Yanıt.')
        await al('seo_baslik').fill('Panel Denemesi SEO'); await al('seo_aciklama').fill('kısa'); k('SEO sınırı uyarır', await pg.locator('[data-engel] >> text=110–160').count() == 1); await al('seo_aciklama').fill('Açıklama ' * 14)
        k('kaydedilmeden yayınlanamaz', await pg.locator('[data-yayinla]').is_disabled()); await kaydet(); k('kayıttan sonra adres çubuğu kaydı gösterir', re.search(r'#/video/\d+$', pg.url), pg.url)
        t = tempfile.mkdtemp(); from PIL import Image
        Image.new('RGB', (1600, 900), (200, 16, 28)).save(t + '/k.png'); Image.new('RGB', (300, 200)).save(t + '/kucuk.png'); open(t + '/bozuk.mp4', 'wb').write(b'MZ' * 900)
        await pg.set_input_files('[data-kapak]', t + '/kucuk.png'); await pg.wait_for_selector('.toast.err:has-text("En az 1200")'); k('küçük kapak reddedilir', True)
        await pg.set_input_files('[data-kapak]', t + '/k.png'); await pg.wait_for_selector('.vkapak'); await bekle("document.querySelector('.vkapak').naturalWidth===1280"); k('kapak boyutlandırılıp kaydedilir', True)
        k('onaysız yayınlanamaz', await pg.locator('[data-yayinla]').is_disabled() and await pg.locator('[data-engel] li').count() == 1); await onayla(); k('onaydan sonra yayın açılır', await pg.locator('[data-yayinla]').is_enabled())
        await pg.screenshot(path=CIK + '/panel-duzenleme-masaustu.png', full_page=True)
        await pg.click('[data-yayinla]'); k('yayın öncesi onay penceresi 8 ürün sayfasını söyler', '8 ürün sayfasında' in await pg.locator('.modal').inner_text()); await pg.locator('.modal >> text=Yayınla >> nth=-1').click(); await pg.wait_for_selector('.toast:has-text("Site güncellemesi başlatıldı")'); k('yayınla iş akışını başlatır', durum()['github'] == 1)
        await al('ozet').fill('Değişen teknik metin.'); await kaydet(); k('metin değişince onay düşer', await pg.locator('[data-onay]').count() == 1); k('yayınlanmamış değişiklik gösterilir', await pg.locator('text=Yayınlanmamış değişiklik').count() >= 1)
        # 2) MP4 kaydı
        await pg.goto(B + '/yonetim/#/videolar'); await pg.click('text=Yeni video'); await al('baslik').fill('MP4 Denemesi'); await pg.click('[data-kaynak=mp4]')
        await pg.set_input_files('[data-mp4]', t + '/bozuk.mp4'); await pg.wait_for_selector('.toast.err:has-text("geçerli bir MP4 değil")'); k('MP4 olmayan dosya reddedilir', not durum()['depo'])
        await pg.set_input_files('[data-mp4]', MP4); await pg.wait_for_selector('.toast:has-text("Video yüklendi")'); d = durum()['depo']; k('MP4 yalnızca kapalı depoya gider', len(d) == 1 and d[0].startswith('taslak/'), d)
        k('ses hakkı yeni dosyada doğrulanmamış', await al('ses').input_value() == 'belirsiz'); await pg.reload(); await pg.wait_for_selector('.vizle'); await bekle("document.querySelector('.vizle').readyState>=2"); k('taslak video panelde oynatılabilir', True)
        await pg.evaluate("()=>new Promise(r=>{const v=document.querySelector('.vizle');v.onseeked=r;v.currentTime=3})"); await pg.click('text=Videodaki kareyi kullan'); await pg.wait_for_selector('.vkapak'); k('videodan kapak alınır', True)
        await pg.click('nav >> text=Video Yönetimi'); await pg.wait_for_selector('[data-video="mp4-denemesi"]'); k('liste iki kaydı gösterir', await pg.locator('[data-video]').count() == 2); await pg.screenshot(path=CIK + '/panel-liste-masaustu.png')
        await pg.fill('input[type=search]', 'g01-red'); k('ürün koduyla arama', await pg.locator('[data-video]').count() == 1)
        # 3) örnek kayıt dosyası + mobil
        await pg.goto(B + '/yonetim/#/video/yeni'); await pg.wait_for_selector('[data-kayit]', state='attached'); await pg.set_input_files('[data-kayit]', 'content/video/ornek/ornek-video.json'); await bekle("document.querySelector('[data-alan=slug]').value==='ornek-video'"); k('V1 kaydı içe aktarılır', '[Site içi bağlantı](/rehber/)' in await al('anlatim_t').input_value())
        for g in (360, 768, 1024, 1440):
            await pg.set_viewport_size({'width': g, 'height': 800}); await pg.wait_for_timeout(150); k(f'düzenleme ekranı {g} px taşmıyor', await pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        await pg.set_viewport_size({'width': 390, 'height': 844}); await pg.screenshot(path=CIK + '/panel-duzenleme-mobil.png', full_page=True)
        etiketsiz = await pg.evaluate("[...document.querySelectorAll('.page input:not([type=file]):not([type=date]),.page select,.page textarea')].filter(e=>!e.labels?.length&&!e.getAttribute('aria-label')).map(e=>e.outerHTML.slice(0,90))"); k('tüm alanların etiketi var', not etiketsiz, etiketsiz)
        k('konsol hatası yok', not hata, hata[:3]); k('dış adrese istek yok', not dis, dis[:3]); await b.close()
    print(f'{sum(SON)}/{len(SON)} geçti'); sys.exit(0 if all(SON) else 1)
asyncio.run(main())
