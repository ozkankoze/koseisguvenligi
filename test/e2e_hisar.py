"""Tarayıcı kabul testi: Hisar Makina teklifini panel arayüzünden baştan sona hazırlar.
Kullanım: python3 test/e2e_hisar.py http://localhost:8787 eposta sifre cikti_klasoru
"""
import asyncio, sys, re, os
from playwright.async_api import async_playwright, expect

BASE, EMAIL, PW, OUT = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
HISAR = [('BD-D01', '2', '2'), ('BD-D02', '2', '2'), ('BD-F01', '2', '6'), ('BD-D24W', '2', '4'), ('BD-D43', '1', '7,50'), ('BD-K45', '2', '3,50'), ('BD-G01-RED', '8', '5')]
sonuc = []
def kayit(ad, ok_, detay=''):
    sonuc.append((ad, ok_, detay)); print(('GEÇTİ ' if ok_ else 'KALDI ') + ad + (f' — {detay}' if detay else ''))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, locale='tr-TR', timezone_id='Europe/Istanbul', accept_downloads=True)
        pg = await ctx.new_page()
        hatalar = []
        pg.on('pageerror', lambda e: hatalar.append(str(e)))
        pg.on('console', lambda m: hatalar.append(m.text) if m.type == 'error' and '401' not in m.text and '422' not in m.text else None)  # 401: oturumsuz deneme, 422: taranmış PDF (beklenen)

        # yetkisiz erişim: panel giriş ekranını gösterir, veri sızmaz
        await pg.goto(BASE + '/yonetim/#/teklifler'); await pg.wait_for_timeout(800)
        kayit('Oturumsuz kullanıcı giriş ekranına düşer', await pg.locator('text=Devam etmek için giriş yapın').count() == 1)
        await pg.screenshot(path=f'{OUT}/01-giris.png')

        await pg.fill('input[type=email]', EMAIL); await pg.fill('input[type=password]', 'yanlis-sifre-1')
        await pg.click('button[type=submit]'); await pg.wait_for_timeout(600)
        kayit('Hatalı şifre reddedilir', await pg.locator('text=E-posta veya şifre hatalı').count() == 1)
        await pg.fill('input[type=password]', PW); await pg.click('button[type=submit]')
        await pg.wait_for_selector('.nav'); kayit('Giriş başarılı, panel açıldı', True)

        # yeni teklif + yeni müşteri
        await pg.goto(BASE + '/yonetim/#/teklif/yeni'); await pg.wait_for_selector('text=Müşteri ve teklif bilgileri')
        await pg.click('button:has-text("Yeni müşteri")')
        m = pg.locator('.modal')
        await m.locator('label:has-text("Firma unvanı") input').fill('Hisar Makina Ticaret A.Ş.')
        await m.locator('label:has-text("Yetkili kişi") input').fill('Yusuf Bey')
        await m.locator('label:has-text("Sektör") input').fill('Makina')
        await m.locator('label:has-text("Telefon") input').first.fill('0212 555 00 00')
        await m.locator('label:has-text("WhatsApp") input').fill('90 532 000 00 00')
        await m.locator('label:has-text("E-posta") input').fill('satinalma@hisarmakina.example')
        await m.locator('button:has-text("Kaydet")').click(); await pg.wait_for_timeout(700)
        await pg.screenshot(path=f'{OUT}/dbg-musteri.png')
        kayit('Teklif ekranından yeni müşteri eklendi', await pg.locator('.modal').count() == 0 and await pg.locator('button:has-text("Değiştir")').count() == 1)

        # tarih girişi GG.AA.YYYY (tarayıcı dilinden bağımsız)
        t1 = pg.locator('input[data-tarih] >> nth=0'); t2 = pg.locator('input[data-tarih] >> nth=1')
        await t1.fill(''); await t1.type('25122026'); await t2.fill(''); await t2.type('31122026')
        kayit('Tarih alanları GG.AA.YYYY biçiminde', await t1.input_value() == '25.12.2026' and await t2.input_value() == '31.12.2026', f'{await t1.input_value()} / {await t2.input_value()}')
        await t2.fill(''); await t2.type('31022026'); await pg.locator('label:has-text("KDV oranı") input').click(); await pg.wait_for_timeout(200)
        kayit('Geçersiz tarih (31.02.2026) uyarı verir', await pg.locator('text=Geçerli bir tarih yazın').count() >= 1)
        await t2.fill(''); await t2.type('31122026')
        await pg.click('.seg button:has-text("USD")')
        await pg.locator('label:has-text("KDV oranı") input').fill('20')

        for kod, adet, fiyat in HISAR:
            ara = pg.locator('[data-urun-ara]')
            await ara.click(); await ara.fill(kod); await pg.wait_for_timeout(300)
            if not await pg.locator('.adder .combo .list .opt .code').count():
                await pg.screenshot(path=f'{OUT}/dbg-arama.png'); print('liste:', await pg.locator('.adder').inner_text())
            ilk = pg.locator('.adder .combo .list .opt').first
            ilk_kod = (await ilk.locator('.code').inner_text()).strip()
            if ilk_kod != kod: kayit(f'Aramada ilk sonuç {kod}', False, ilk_kod)
            await ara.press('Enter'); await pg.wait_for_timeout(150)
            satir = pg.locator('.items .it:not(.head)').last
            await satir.locator('input[aria-label="Adet"]').fill(adet)
            await satir.locator('input[aria-label="Birim fiyat"]').fill(fiyat)
            if kod != 'BD-G01-RED': await satir.locator('select[aria-label="Stok durumu"]').select_option('stokta')
            await satir.locator('input[aria-label="Teslim süresi"]').fill('Aynı gün kargo')
        kodlar = [ (await x.inner_text()).strip() for x in await pg.locator('.items .it:not(.head) .code').all()]
        kayit('7 ürün katalogdan kodla eklendi', kodlar == [h[0] for h in HISAR], ', '.join(kodlar))
        gorsel = await pg.locator('.items .it:not(.head) img.th').count()
        kayit('Ürün görselleri otomatik geldi', gorsel == 7, f'{gorsel}/7')
        varsayilan = await pg.locator('.items .it:not(.head)').last.locator('select[aria-label="Stok durumu"]').input_value()
        kayit('Stok varsayılanı "teyit edilecek" (otomatik stok garantisi yok)', varsayilan == 'teyit', varsayilan)

        # teklife özel ad / açıklama / görsel (katalog değişmez)
        d24 = pg.locator('.items .it:not(.head)').nth(3)
        await d24.locator('button:has-text("düzenle")').click(); await pg.wait_for_selector('.modal textarea')
        md = pg.locator('.modal')
        await md.locator('label:has-text("Ürün adı") input').fill('Minyatür Devre Kesici Kilidi (Beyaz, BD-D24W)')
        await md.locator('textarea').fill('Renk: Beyaz\nKilit deliği: Ø8,6 mm\nUyum: 12 mm\'ye kadar otomat kolları')
        await md.locator('button:has-text("Katalogdan seç")').click(); await pg.wait_for_timeout(500)
        await md.locator('.gsec input').fill('BD-D25'); await pg.wait_for_timeout(300)
        await md.locator('.gopt').first.click()
        await md.locator('input[type=file]').set_input_files('test/fixtures/ornek-gorsel.png'); await pg.wait_for_timeout(1200)
        await pg.screenshot(path=f'{OUT}/14-kalem-duzenle.png')
        await md.locator('button:has-text("Teklifte kullan")').click(); await pg.wait_for_timeout(300)
        kayit('Kalem teklife özel düzenlendi', await d24.locator('.badge:has-text("Teklife özel")').count() == 1 and 'Beyaz' in await d24.inner_text())

        await pg.locator('label:has-text("Ödeme") input').fill('Peşin')
        await pg.locator('label:has-text("Kargo") input').fill('Alıcı ödemeli')
        await pg.locator('label:has-text("Sevkiyat") input').fill('Sipariş onayına istinaden aynı gün kargo.')

        ozet = await pg.locator('.totals').inner_text()
        kayit('Canlı özet: 82,50 USD KDV hariç, 16,50 KDV, 99,00 toplam', all(s in ozet for s in ['82,50 USD', '16,50 USD', '99,00 USD']), ozet.replace('\n', ' | '))
        kayit('7 kalem · 19 adet', '7 kalem · 19 adet' in await pg.locator('.card .hd:has-text("Özet")').inner_text())

        # sürükle-bırak: 2. satırı 1. satırın üstüne taşı, sonra geri al
        async def surukle(src_i, dst_i, yukari=True):
            g = pg.locator('.items .it:not(.head) .grip')
            await g.nth(dst_i).scroll_into_view_if_needed()
            s_, d_ = await g.nth(src_i).bounding_box(), await g.nth(dst_i).bounding_box()
            await pg.mouse.move(s_['x'] + 8, s_['y'] + 12); await pg.mouse.down()
            hedef = d_['y'] + (2 if yukari else d_['height'] + 40)
            for i in range(1, 21):
                await pg.mouse.move(s_['x'] + 8, s_['y'] + 12 + (hedef - s_['y'] - 12) * i / 20); await pg.wait_for_timeout(25)
            await pg.mouse.up(); await pg.wait_for_timeout(400)
            return [(await x.inner_text()).strip() for x in await pg.locator('.items .it:not(.head) .code').all()]
        k2 = await surukle(1, 0)
        kayit('Sürükle-bırak ile sıralama', k2[:2] == ['BD-D02', 'BD-D01'], ', '.join(k2))
        await pg.screenshot(path=f'{OUT}/04-teklif-surukle.png')
        k3 = await surukle(1, 0)
        if k3[:2] != ['BD-D01', 'BD-D02']: k3 = await surukle(0, 1, yukari=False)
        kayit('Sürükle-bırak ile eski sıraya dönüş', k3 == [h[0] for h in HISAR], ', '.join(k3))
        await pg.click('button:has-text("Kaydet")'); await pg.wait_for_timeout(1500)
        baslik = await pg.locator('.top h1').inner_text()
        src = await pg.locator('.items .it:not(.head) img.th').nth(3).get_attribute('src')
        srcs = [await x.get_attribute('src') for x in await pg.locator('.items .it:not(.head) img.th').all()]
        kayit('Görseller teklif sürümüne sabitlendi', len(srcs) == 7 and all('r=image&id=' in x for x in srcs), src)
        teyit = await pg.locator('.items .it:not(.head)').first.locator('.stok small').inner_text()
        kayit('Stok teyidi kullanıcı ve zamanla kaydedildi', 'Teyit:' in teyit and re.search(r'\d\d\.\d\d\.\d{4} \d\d:\d\d', teyit) is not None, teyit)
        kayit('Teklif kaydedildi, numara atandı', bool(re.match(r'TKL-2026-\d{4}$', baslik)), baslik)
        await pg.screenshot(path=f'{OUT}/03-teklif-olusturucu.png', full_page=True)

        # canlı PDF önizleme
        await pg.click('button:has-text("Önizleme")')
        await pg.wait_for_selector('.pv canvas', timeout=30000); await pg.wait_for_timeout(800)
        sayfa = await pg.locator('.pv canvas').count()
        kayit('7 kalemlik teklif tek A4 sayfasına sığıyor', sayfa == 1, f'{sayfa} sayfa')
        await pg.screenshot(path=f'{OUT}/05-pdf-onizleme.png')
        await pg.click('.modal .mh button[aria-label=Kapat]')

        async with pg.expect_download(timeout=60000) as d:
            await pg.click('.top button:has-text("PDF indir")')
        dl = await d.value; yol = f'{OUT}/Hisar_Makina_{baslik}.pdf'; await dl.save_as(yol)
        kayit('PDF indirildi', os.path.getsize(yol) > 20000, f'{os.path.getsize(yol)//1024} KB')

        # WhatsApp metni hazırlama (gönderim yok)
        await pg.click('button:has-text("WhatsApp mesajı")'); await pg.wait_for_selector('.modal textarea')
        wa = await pg.locator('.modal textarea').input_value()
        kayit('WhatsApp taslağında varsayılan olarak fiyat yok', baslik in wa and 'USD' not in wa and 'Toplam' not in wa)
        await pg.locator('.modal [data-fiyat-ekle]').check(); await pg.wait_for_timeout(200)
        wa2 = await pg.locator('.modal textarea').input_value()
        kayit('İstenirse fiyat eklenebiliyor', '82,50 USD + KDV' in wa2)
        await pg.locator('.modal [data-fiyat-ekle]').uncheck(); await pg.wait_for_timeout(200)
        link = await pg.locator('.modal a:has-text("WhatsApp")').get_attribute('href')
        kayit('WhatsApp bağlantısı yalnızca taslak açar', link.startswith('https://wa.me/905320000000?text='))
        await pg.screenshot(path=f'{OUT}/06-whatsapp-metni.png')
        await pg.click('.modal .mh button[aria-label=Kapat]')

        # durum: müşteriye iletildi -> düzenleme kilitlenir
        await pg.click('button:has-text("Durum: Taslak")')
        await pg.locator('.modal select').select_option('iletildi'); await pg.click('.modal button:has-text("Kaydet")'); await pg.wait_for_timeout(500)
        uyari = await pg.locator('text=Stok teyidi yapılmamış kalemler var').count()
        kayit('Teyitsiz stokla gönderimde uyarı çıkıyor', uyari == 1)
        await pg.screenshot(path=f'{OUT}/15-stok-uyarisi.png')
        await pg.click('.modal button:has-text("Yine de devam et")'); await pg.wait_for_timeout(900)
        kayit('Gönderilen teklif salt okunur olur', await pg.locator('text=gönderilmiş sürüm korunur').count() == 1)

        # pano
        await pg.goto(BASE + '/yonetim/#/pano'); await pg.wait_for_selector('text=Teklif tutarları'); await pg.wait_for_timeout(500)
        pano = await pg.locator('.page').inner_text()
        kayit('Pano bekleyen teklifi ve USD tutarını gösterir', '82,50 USD' in pano)
        await pg.screenshot(path=f'{OUT}/02-pano.png', full_page=True)

        # talep analizi: karışık Excel
        await pg.goto(BASE + '/yonetim/#/talepler'); await pg.wait_for_selector('text=Yeni talep listesi')
        await pg.locator('input[type=file]').set_input_files('test/fixtures/karisik-talep.xlsx')
        await pg.wait_for_selector('text=Karar bekleyen', timeout=30000); await pg.wait_for_timeout(800)
        kayit('Excel talep listesi analiz edildi', await pg.locator('.ln2').count() == 10, f"{await pg.locator('.ln2').count()} satır")
        kayit('Teklif oluşturma, müşteri ve onay olmadan pasif', await pg.locator('button:has-text("onaylı satırla teklif oluştur")').is_disabled())
        await pg.screenshot(path=f'{OUT}/07-talep-analizi.png', full_page=True)

        # talep analizi: çok satırlı hücreli, görsel/koşul bölümlü PDF (Hisar yapısı)
        await pg.goto(BASE + '/yonetim/#/talepler'); await pg.wait_for_selector('text=Yeni talep listesi')
        await pg.locator('input[type=file]').set_input_files('test/fixtures/hisar-benzeri.pdf')
        await pg.wait_for_selector('text=Karar bekleyen', timeout=30000); await pg.wait_for_timeout(2500)
        n = await pg.locator('.ln2').count()
        kayit('PDF talebi 7 ürün kalemi olarak okundu (koşullar ürün değil)', n == 7, f'{n} kalem')
        kayit('Toplam adet 19', await pg.locator('dt:has-text("Toplam adet") + dd').inner_text() == '19')
        kayit('Teklif koşulları ayrı kartta', await pg.locator('.card h2:has-text("Koşul")').count() >= 1 or await pg.locator('text=Ürün olarak analiz edilmedi').count() >= 1)
        ilk2 = [await pg.locator('.ln2').nth(i).inner_text() for i in range(2)]
        kayit('POS satırında BD-D01, PIS satırında BD-D02 ilk öneri', 'BD-D01' in ilk2[0] and 'BD-D02' in ilk2[1] and 'BD-D02' not in ilk2[0].split('Diğer adaylar')[0])
        k6 = await pg.locator('.ln2').nth(5).inner_text()
        kayit('6 mm kelepçe talebinde 3 mm BD-K45 elenir, gerekçesi gösterilir', 'BD-K46' in k6 and 'elenen' in k6.lower())
        await pg.screenshot(path=f'{OUT}/07b-pdf-talep.png', full_page=True)
        # onaylanan satır kartında ikon taşması olmamalı (kart boyunda dev onay işareti hatası)
        await pg.locator('.ln2').nth(0).locator('button:has-text("onayla")').first.click(); await pg.wait_for_selector('.ln2 .decided')
        buyuk = await pg.evaluate("[...document.querySelectorAll('.ln2 svg')].filter(s => s.getBoundingClientRect().width > 40).length")
        kayit('Onaylanan satırda ikon boyutu normal (taşma yok)', buyuk == 0, f'{buyuk} büyük ikon')
        await pg.locator('.ln2').nth(0).locator('button:has-text("Geri al")').click(); await pg.wait_for_timeout(400)

        # taranmış PDF: yerel OCR, kontrol onayı olmadan analize gönderilmez
        await pg.goto(BASE + '/yonetim/#/talepler'); await pg.wait_for_selector('text=Yeni talep listesi')
        await pg.locator('input[type=file]').set_input_files('test/fixtures/taranmis-talep.pdf')
        await pg.wait_for_selector('text=Yerel OCR ile oku', timeout=20000)
        kayit('Taranmış PDF algılandı, yerel OCR önerildi', True)
        await pg.click('.modal button:has-text("Yerel OCR ile oku")')
        await pg.wait_for_selector('[data-ocr-metin]', timeout=180000)
        metin = await pg.locator('[data-ocr-metin]').input_value()
        kayit('OCR metni tarayıcıda okundu (kodlar ve adetler)', all(k in metin for k in ['BD-G01-RED', 'BD-D01', 'BD-F01', 'BD-K01']), metin.replace('\n', ' | ')[:160])
        kayit('Kontrol onayı olmadan analize gönderilemez', await pg.locator('.modal button:has-text("Analize gönder")').is_disabled())
        await pg.screenshot(path=f'{OUT}/16-ocr.png')
        await pg.locator('[data-ocr-kontrol]').check(); await pg.click('.modal button:has-text("Analize gönder")')
        await pg.wait_for_selector('text=yerel OCR', timeout=30000); await pg.wait_for_timeout(600)
        bekleyen_ocr = await pg.locator('.ln2').count()
        kayit('OCR satırları tek tek onay bekliyor (toplu onay yok)', bekleyen_ocr >= 3 and await pg.locator('text=OCR ile okundu').count() >= 3, f'{bekleyen_ocr} satır')
        await pg.screenshot(path=f'{OUT}/17-ocr-talep.png', full_page=True)

        # müşteriler
        await pg.goto(BASE + '/yonetim/#/musteriler'); await pg.wait_for_selector('text=Hisar Makina'); await pg.wait_for_timeout(300)
        await pg.screenshot(path=f'{OUT}/08-musteriler.png')
        await pg.click('text=Hisar Makina Ticaret A.Ş.'); await pg.wait_for_selector('text=Firma bilgileri'); await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/09-musteri-detay.png')
        await pg.goto(BASE + '/yonetim/#/gecmis'); await pg.wait_for_timeout(800); await pg.screenshot(path=f'{OUT}/10-islem-gecmisi.png')
        await pg.goto(BASE + '/yonetim/#/ayarlar'); await pg.wait_for_timeout(800); await pg.screenshot(path=f'{OUT}/11-ayarlar.png', full_page=True)

        # tablet ve mobil
        for ad, w, h in [('tablet', 820, 1180), ('mobil', 390, 844)]:
            mp = await ctx.new_page(); await mp.set_viewport_size({'width': w, 'height': h})
            await mp.goto(BASE + '/yonetim/#/pano'); await mp.wait_for_timeout(1200)
            await mp.screenshot(path=f'{OUT}/12-{ad}-pano.png')
            await mp.goto(BASE + '/yonetim/#/teklifler'); await mp.wait_for_timeout(1000)
            await mp.click('a.code'); await mp.wait_for_timeout(1500)
            await mp.screenshot(path=f'{OUT}/13-{ad}-teklif.png', full_page=True)
            yatay = await mp.evaluate('document.documentElement.scrollWidth > window.innerWidth + 1')
            kayit(f'{ad}: yatay taşma yok', not yatay)
            await mp.close()

        kayit('Tarayıcı konsolunda hata yok', not hatalar, '; '.join(hatalar[:3]))
        await b.close()
    open(f'{OUT}/e2e-sonuc.txt', 'w').write('\n'.join(('GEÇTİ ' if o else 'KALDI ') + a + (f' — {d}' if d else '') for a, o, d in sonuc))
    sys.exit(0 if all(o for _, o, _ in sonuc) else 1)

asyncio.run(main())
