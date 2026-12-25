"""PDF sayfalama testi: 1–80 kalemlik tekliflerde boş sayfa oluşmaz; 7 kalem tek sayfadır.
Kullanım: python3 test/pdf_sayfa.py http://localhost:8787 eposta sifre"""
import asyncio, sys, json
from playwright.async_api import async_playwright
BASE, EMAIL, PW = sys.argv[1:4]
JS = r'''async (n) => {
  const { teklifPdfBlob } = await import('/yonetim/js/pdf.js');
  const { api } = await import('/yonetim/js/ui.js');
  const ayar = await api('settings');
  const kat = await api('katalog');
  const items = Array.from({ length: n }, (_, i) => { const k = kat.items[(i * 7) % kat.items.length];
    return { product_code: k.code, product_name: k.name, image: k.img, specs: k.specs, qty: String(1 + i % 5), unit: 'Adet', unit_price: '12.5', discount_pct: i % 4 ? '0' : '5', stock_status: ['teyit','stokta','siparis'][i % 3], lead_time: i % 3 === 2 ? '2 hafta' : 'Aynı gün kargo', note: i % 9 === 0 ? 'Kalem notu örneği' : null, match_type: 'katalog' }; });
  const t = { number: 'TKL-TEST', label: 'TKL-TEST', currency: 'TRY', quote_date: '2026-12-25', valid_until: '2027-01-01', vat_rate: '20', vat_mode: 'haric', discount_pct: '0',
    payment_terms: 'Peşin', shipping_terms: 'Alıcı ödemeli', delivery_terms: 'Sipariş onayına istinaden aynı gün kargo.', conditions: ayar.teklif.kosullar, notes: n % 2 ? 'Özel not satırı' : '',
    customer_snapshot: { company: 'Örnek Sanayi A.Ş. (kurgusal)', contact: 'Ali Bey', phone: '0212 000 00 00', email: 'ornek@ornek.invalid' }, items };
  const blob = await teklifPdfBlob(t, ayar);
  const pdfjs = await import('/yonetim/vendor/pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = '/yonetim/vendor/pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const sayfalar = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const s = tc.items.map(x => x.str).join(' ');
    // üst/alt bilgi dışında gerçek içerik: kalem kodu, toplam veya imza
    sayfalar.push(/BD-|GENEL TOPLAM|Saygılarımızla|TEKLİF KOŞULLARI/.test(s.replace(/Köse İş Güvenliği.*Sayfa \d+ \/ \d+/, '')));
  }
  return { n, sayfa: doc.numPages, icerikli: sayfalar };
}'''
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page()
        await pg.goto(BASE + '/yonetim/'); await pg.fill('input[type=email]', EMAIL); await pg.fill('input[type=password]', PW)
        await pg.click('button[type=submit]'); await pg.wait_for_selector('.nav')
        hata = 0
        for n in [1, 5, 7, 8, 10, 12, 14, 16, 18, 20, 25, 30, 42, 60, 80]:
            r = await pg.evaluate(JS, n)
            bos = [i + 1 for i, ok in enumerate(r['icerikli']) if not ok]
            durum = 'GEÇTİ' if not bos and (n != 7 or r['sayfa'] == 1) else 'KALDI'
            if durum == 'KALDI': hata += 1
            print(f"{durum} {n:>3} kalem -> {r['sayfa']} sayfa{' · boş sayfa: ' + str(bos) if bos else ''}")
        await b.close()
        sys.exit(1 if hata else 0)
asyncio.run(main())
