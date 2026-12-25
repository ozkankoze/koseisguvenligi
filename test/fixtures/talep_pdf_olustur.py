"""V1.2 regresyon belgeleri: farklı düzenlerde KURGUSAL talep listeleri (gerçek müşteri verisi içermez).
- tablo-gorselli.pdf      : çizgili tablo, görsel sütunu, çok satırlı hücreler (dikey ortalı), giriş ve koşullar bölümü
- hisar-benzeri.pdf      : gerçek Hisar belgesinin gözlemlenen yapısına benzeyen 7 kalemlik tablo (kabul testi vekili)
- cizgisiz-cok-sayfa.pdf : çizgisiz (boşlukla hizalı) tablo, 2 sayfa, tekrarlanan başlık, toplam satırı ve notlar
- ingilizce.pdf          : İngilizce başlıklar, "pcs" birimi, harici kodlar
- cok-satirli.xlsx       : açıklaması alt satırlara bölünmüş Excel, koşullar satırları
- karisik.csv            : harici kodlar, eksik adet
"""
import os, io
from PIL import Image as PImage
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer, Image
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
import openpyxl

D = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(D))
pdfmetrics.registerFont(TTFont('DV', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
pdfmetrics.registerFont(TTFont('DVB', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'))
P = ParagraphStyle('p', fontName='DV', fontSize=9, leading=11.5)
PC = ParagraphStyle('pc', parent=P, alignment=1)
PB = ParagraphStyle('pb', fontName='DVB', fontSize=9, leading=11.5)
H = ParagraphStyle('h', fontName='DVB', fontSize=14, leading=18)

def gorsel(kod, w=18 * mm):
    p = os.path.join(ROOT, 'urunler', f'{kod}.webp')
    im = PImage.open(p).convert('RGB'); b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0)
    return Image(b, width=w, height=w)

def cizgili(dosya, baslik, giris, sutunlar, satirlar, kosullar, genislik, gorselli=True):
    doc = SimpleDocTemplate(os.path.join(D, dosya), pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=16 * mm, bottomMargin=16 * mm)
    akis = [Paragraph(baslik, H), Spacer(1, 4)]
    for g in giris: akis += [Paragraph(g, P), Spacer(1, 2)]
    akis.append(Spacer(1, 8))
    data = [[Paragraph(s, PB) for s in sutunlar]]
    for r in satirlar:
        data.append([Paragraph(str(r[0]), PC)] + ([gorsel(r[1])] if gorselli else []) + [Paragraph(x, P) for x in r[2:-1]] + [Paragraph(r[-1], PC)])
    t = Table(data, colWidths=genislik, repeatRows=1)
    t.setStyle(TableStyle([('GRID', (0, 0), (-1, -1), 0.6, colors.black), ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
                           ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#E8E8E8'))]))
    akis += [t, Spacer(1, 12)]
    for k in kosullar: akis += [Paragraph(k, PB if k.endswith(':') else P), Spacer(1, 2)]
    doc.build(akis)

# 1) Görselli, çizgili, çok satırlı hücreler
cizgili('tablo-gorselli.pdf', 'EKED Ekipmanları Fiyat Talebi',
        ['Örnek Kimya San. A.Ş. (kurgusal) – Satın Alma Birimi', 'Tarih: 12.12.2026 · İlgili: Ayşe Hanım',
         'Sayın yetkili, aşağıda listelenen ürünler için birim fiyat ve teslim süresi bilgisi rica ederiz.'],
        ['Sıra', 'Ürün Görseli', 'Ürün Adı', 'Teknik Özellik / Model', 'Adet'],
        [(1, 'bd-d02', 'Minyatür Şalter Kilidi<br/>(Pimleri İçe Dönük / PIS)', 'MCB tipi<br/>Rakip kod: ABC-PIS-01', '10 Adet'),
         (2, 'bd-f21', 'Kelebek Vana Kilidi', 'Sap genişliği 30 mm<br/>Kırmızı', '3 Adet'),
         (3, 'bd-g23-blue', 'Emniyet Asma Kilidi<br/>(Çelik Kelepçeli)', '76 mm kelepçe, Mavi gövde<br/>Anahtar tipi: KA (aynı anahtarlı)', '12 Adet'),
         (4, 'bd-k02', 'Çoklandırıcı (Hasp)', 'Çelik, 38 mm çene açıklığı<br/>6 kilit kapasiteli', '4 Adet'),
         (5, 'bd-l01', 'Kablolu Kilitleme Cihazı', 'Kablo: 2 m uzunluk, 3,5 mm çap<br/>(ölçü 120 x 60 x 45 mm gövde)', '2 Adet'),
         (6, 'bd-x04', 'Grup Kilitleme Kutusu', '12 + 1 kilit kapasiteli<br/>Taşınabilir', '—')],
        ['Teklif Koşulları ve Notlar:', '• Fiyatların KDV hariç ve nakliye dahil olarak belirtilmesini rica ederiz.',
         '• Ödeme 30 gün vadelidir. Teslim süresi 2 hafta içinde olmalıdır.', '• 3 adet numune talep edilebilir.'],
        [12 * mm, 24 * mm, 48 * mm, 70 * mm, 24 * mm])

# 2) Hisar belgesinin gözlemlenen yapısına benzeyen vekil belge (gerçek belge gelene kadar)
cizgili('hisar-benzeri.pdf', 'EKED Fiyat Teklifi Talep Listesi',
        ['Firma: Kurgusal Makina Ltd.', 'Aşağıdaki ürünler için fiyat teklifinizi rica ederiz.'],
        ['Sıra', 'Ürün Adı', 'Tip / Model / Özellik', 'Adet'],
        [(1, None, 'Mini Şalter Kilitleme Aparatı<br/>(Pimleri Dışa Dönük / POS)', 'MCB / Minyatür Şalter Tipi', '2 Adet'),
         (2, None, 'Mini Şalter Kilitleme Aparatı<br/>(Pimleri İçe Dönük / PIS)', 'MCB / Minyatür Şalter Tipi', '2 Adet'),
         (3, None, 'Küresel Vana Kilidi<br/>(Küçük Boy)', '1/2" – 2" arası boru çaplarına uygun', '2 Adet'),
         (4, None, 'Universal Şalter Kilidi<br/>(El ile sıkıştırmalı)', 'CB-UNI-HT (MCB ve MCBB uyumlu)', '2 Adet'),
         (5, None, 'Elektrik Fiş Kilidi', 'LSP-SRPL-OM (85 x 50 x 59 mm)', '1 Adet'),
         (6, None, 'Dielektrik Çoklayıcı (Hasp)', 'LSP-DEH-Y6 (4 Kilit Kapasiteli, 6 mm<br/>Kelepçe)', '2 Adet'),
         (7, None, 'EKED (LOTO) Asma Kilit', '38 mm Kelepçeli, Kırmızı Gövde<br/>Anahtar tipi: KD (Her kilidin anahtarı<br/>farklı)', '8 Adet')],
        ['Teklif Koşulları ve Notlar:', '• Teklifinizin birim ve toplam tutarları içermesini rica ederiz.',
         '• Fiyatların nakliye dahil ve hariç olarak belirtilmesini rica ederiz.',
         '• Belirtilen ürün kodlarının muadili teklif edilecekse lütfen marka/model bilgisini belirtiniz.'],
        [14 * mm, 62 * mm, 80 * mm, 22 * mm], gorselli=False)

# 3) Çizgisiz, iki sayfa, tekrar eden başlık
c = canvas.Canvas(os.path.join(D, 'cizgisiz-cok-sayfa.pdf'), pagesize=A4)
urunler = [('Emniyet asma kilidi naylon kelepçe 38 mm sarı', 'BD-G12-YLW', 'KD', 20), ('Kelebek vana kilidi', '', 'sap 8-42 mm', 4),
           ('Küresel vana kilidi DN50-DN100', '', '', 6), ('MCB kilidi POW geniş pim', '', 'pim aralığı 18 mm', 15), ('Etiket "Çalıştırmayın"', '', 'PVC 75 x 146 mm', 100),
           ('Kablolu kilit 1,8 m', '', '4,8 mm çelik kablo', 3), ('Plastik çoklandırıcı iletken olmayan', '', '6 delikli', 8), ('Pnömatik hızlı bağlantı kilidi', '', '', 5)]
y = None; sayfa = 1; satir = 0
def baslik_ciz(c, y):
    c.setFont('DVB', 9)
    for t, x in [('No', 40), ('Malzeme Adı', 70), ('Kod', 300), ('Açıklama', 370), ('Miktar', 490), ('Birim', 535)]: c.drawString(x, y, t)
    return y - 16
c.setFont('DVB', 13); c.drawString(40, 800, 'MALZEME TALEP FORMU (kurgusal)'); c.setFont('DV', 9); c.drawString(40, 784, 'Talep eden: Bakım Müdürlüğü · Tarih: 01.12.2026')
y = baslik_ciz(c, 750)
for i in range(1, 61):
    ad, kod, ac, q = urunler[(i - 1) % len(urunler)]
    if y < 70:
        c.showPage(); sayfa += 1; y = baslik_ciz(c, 800)
    c.setFont('DV', 9)
    c.drawString(40, y, str(i)); c.drawString(70, y, ad[:40]); c.drawString(300, y, kod); c.drawString(370, y, ac[:22]); c.drawRightString(520, y, str(q + i % 3)); c.drawString(535, y, 'Adet')
    y -= 14
c.setFont('DVB', 9); c.drawString(370, y - 10, 'Genel Toplam'); c.drawRightString(520, y - 10, '999')
c.setFont('DV', 9); c.drawString(40, y - 40, 'Notlar: Teklif 15 gün geçerli olmalıdır. Fiyatlar TL ve KDV hariç olmalıdır.'); c.save()

# 4) İngilizce
cizgili('ingilizce.pdf', 'Request for Quotation – Lockout Devices', ['Fictional Industries Ltd.'],
        ['Item', 'Description', 'Part No.', 'Qty'],
        [(1, None, 'Safety padlock, nylon shackle, 38 mm, red, keyed different', 'MSL-410RED', '25 pcs'),
         (2, None, 'Ball valve lockout for 1/4" - 1" valves', 'BV-S01', '6 pcs'),
         (3, None, 'Non-conductive hasp, 6 locks', 'NCH-6', '4 pcs'),
         (4, None, 'Electrical plug lockout, cable up to 20 mm', 'PL-20', '2 pcs')],
        ['Terms:', 'Please quote CIF Istanbul. Validity 30 days.'], [14 * mm, 90 * mm, 40 * mm, 24 * mm], gorselli=False)

# 5) Çok satırlı Excel
wb = openpyxl.Workbook(); ws = wb.active
ws.append(['Talep Listesi (kurgusal)']); ws.append([])
ws.append(['Sıra No', 'Ürün Adı', 'Model', 'Teknik Açıklama', 'Miktar', 'Birim'])
ws.append([1, 'Minyatür şalter kilidi', '', 'Pimleri dışa dönük', 6, 'Adet'])
ws.append(['', '(POS tipi)', '', 'MCB için', None, None])
ws.append([2, 'Kelebek vana kilidi', 'XYZ-BV2', 'Sap genişliği 40 mm', 2, 'Adet'])
ws.append([3, 'Emniyet asma kilidi', '', '38 mm çelik kelepçe', 10, 'Adet'])
ws.append(['', '', '', 'Kırmızı, KD', None, None])
ws.append([4, 'Grup kilitleme kutusu', '', '', None, 'Adet'])
ws.append([]); ws.append(['', 'Toplam', '', '', 18, ''])
ws.append([]); ws.append(['Notlar:']); ws.append(['Teslim yeri fabrikamızdır. Ödeme 60 gün.'])
wb.save(os.path.join(D, 'cok-satirli.xlsx'))

# 6) CSV
open(os.path.join(D, 'karisik.csv'), 'w', encoding='utf-8').write(
    'Kod;Ürün;Adet\nMSL-S31;Emniyet asma kilidi 38 mm çelik kelepçe;12\n;Fiş kilitleme kutusu kablo 25 mm;\nZZ-1;Kelebek vana kilidi;3\n')
print('ok')

# ---------------- V1.3 ----------------
# 7) HTML'den üretilmiş PDF benzeri: her hücre ayrı dikdörtgen kenarlıkla çizilir (gerçek Hisar belgesi WeasyPrint ile böyle),
#    tablonun altında ayrı çerçeveli "Teklif Koşulları" kutusu. KURGUSAL içerik.
c = canvas.Canvas(os.path.join(D, 'hucre-kenarli.pdf'), pagesize=A4)
W, Hh = A4
c.setFont('DVB', 14); c.drawString(40, Hh - 50, 'SATIN ALMA TALEP FORMU')
c.setFont('DV', 9); c.drawString(40, Hh - 66, 'Kurgusal Plastik San. — bakım departmanı. Aşağıdaki kalemler için teklif rica ederiz.')
kol = [(40, 70, 'No'), (70, 150, 'Görsel'), (150, 300, 'Malzeme Adı'), (300, 470, 'Teknik Özellik'), (470, 555, 'Miktar')]
satirlar7 = [
    ('1', 'BD-D02', ['Minyatür sigorta kilidi', '(pimler içeride / PIS)'], ['Otomat sigortalar için'], '4 Adet'),
    ('2', 'BD-F21', ['Kelebek vana kilidi'], ['Kol genişliği 30 mm\'ye kadar'], '3 Adet'),
    ('3', 'BD-G12-YLW', ['Emniyet asma kilidi'], ['Naylon kelepçe, 38 mm,', 'sarı, farklı anahtarlı'], '12 Adet'),
    ('4', 'BD-L01', ['Kablolu kilitleme cihazı'], ['3,5 mm x 2,4 m çelik kablo'], '2 Adet'),
]
def kutu(x0, y0, x1, y1):  # dört kenar ayrı ayrı (hücre başına)
    c.rect(x0, y0, x1 - x0, y1 - y0, stroke=1, fill=0)
y = Hh - 100; hh = 22
c.setLineWidth(0.6)
for x0, x1, t in kol:
    kutu(x0, y - hh, x1, y); c.setFont('DVB', 9); c.drawString(x0 + 4, y - 14, t)
y -= hh
for no, kod, ad, tek, adet in satirlar7:
    rh = 46
    for x0, x1, _ in kol: kutu(x0, y - rh, x1, y)
    c.setFont('DV', 9); c.drawString(44, y - 26, no)
    im = PImage.open(os.path.join(ROOT, 'urunler', f'{kod.lower()}.webp')).convert('RGB'); b = io.BytesIO(); im.save(b, 'PNG'); b.seek(0)
    from reportlab.lib.utils import ImageReader
    c.drawImage(ImageReader(b), 92, y - 42, 36, 36)
    for i, t in enumerate(ad): c.drawString(154, y - 18 - i * 11, t)
    for i, t in enumerate(tek): c.drawString(304, y - 18 - i * 11, t)
    c.drawString(474, y - 26, adet)
    y -= rh
y -= 14
c.rect(40, y - 60, 515, 60, stroke=1, fill=0)
c.setFont('DVB', 9); c.drawString(48, y - 16, 'Teklif Koşulları:')
c.setFont('DV', 9); c.drawString(56, y - 30, '• Fiyatlar KDV hariç olmalıdır.'); c.drawString(56, y - 42, '• Teslim süresi belirtilmelidir.')
c.save()

# 8) Teknik şartname: tablo yok, numaralı maddeler; genel maddeler ürün değildir
c = canvas.Canvas(os.path.join(D, 'teknik-sartname.pdf'), pagesize=A4)
y = Hh - 50
satirlar8 = [
    ('DVB', 'KİLİTLEME VE ETİKETLEME (LOTO) EKİPMANLARI TEKNİK ŞARTNAMESİ'),
    ('DV', ''),
    ('DVB', '1. GENEL HÜKÜMLER'),
    ('DV', '1.1 Malzemeler yeni ve kullanılmamış olacaktır. Teslimat 30 gün içinde yapılacaktır.'),
    ('DV', '1.2 Yüklenici, ürünlerin CE uygunluk belgelerini teslim edecektir.'),
    ('DVB', '2. MALZEME ÖZELLİKLERİ'),
    ('DV', '2.1 Emniyet asma kilidi – 20 adet: Kilit kolu çelik, kelepçe yüksekliği 38 mm, gövde kırmızı,'),
    ('DV', '      her kilidin anahtarı farklı (KD) olacaktır.'),
    ('DV', '2.2 Minyatür devre kesici (MCB) kilidi, pimleri dışa dönük (POS) tip – 10 adet.'),
    ('DV', '2.3 Küresel vana kilidi; DN15–DN50 vanalara uygun olacaktır. Miktar: 6 adet.'),
    ('DV', '2.4 İletken olmayan (dielektrik) çoklandırıcı, en az 4 kilit kapasiteli – 4 adet.'),
    ('DVB', '3. MUAYENE VE KABUL'),
    ('DV', '3.1 Kabul muayenesi idarenin belirleyeceği komisyonca yapılacaktır.'),
]
for f, t in satirlar8:
    c.setFont(f, 9.5 if f == 'DV' else 10.5); c.drawString(40, y, t); y -= 16
c.save()

# 9) Birleştirilmiş hücreli Excel: iki satırlı başlık (üstte birleştirilmiş "Ürün Bilgisi"), bir kalem iki satıra yayılmış
#    (Sıra ve Miktar dikey birleştirilmiş), "Bölüm" sütunu dikey birleştirilmiş (aşağı kopyalanır)
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Talep'
ws['A1'] = 'KURGUSAL GIDA A.Ş. — MALZEME TALEBİ'
ws.append([])
ws.append(['Sıra', 'Bölüm', 'Ürün Bilgisi', None, 'Miktar', 'Birim'])
ws.append([None, None, 'Malzeme Adı', 'Teknik Detay', None, None])
ws.merge_cells('C3:D3'); ws.merge_cells('A3:A4'); ws.merge_cells('B3:B4'); ws.merge_cells('E3:E4'); ws.merge_cells('F3:F4')
ws.append([1, 'Elektrik', 'Minyatür şalter kilidi', 'Pimleri dışa dönük (POS)', 6, 'Adet'])
ws.append([None, None, None, 'MCB için', None, None])
ws.merge_cells('A5:A6'); ws.merge_cells('E5:E6'); ws.merge_cells('F5:F6'); ws.merge_cells('C5:C6')
ws.append([2, None, 'Elektrik fişi kilitleme kutusu', 'Kablo çapı 25 mm\'ye kadar', 2, 'Adet'])
ws.merge_cells('B5:B7')
ws.append([3, 'Mekanik', 'Küresel vana kilidi', 'DN100', 3, 'Adet'])
ws.append([4, None, 'Kelebek vana kilidi', 'Kol genişliği 40 mm', 1, 'Adet'])
ws.merge_cells('B8:B9')
ws.append([])
ws.append(['Notlar: Fiyatlar KDV hariç verilmelidir.'])
wb.save(os.path.join(D, 'birlesik-hucreli.xlsx'))

# 10) Rakip marka / model kodlu liste (CSV)
open(os.path.join(D, 'rakip-kodlu.csv'), 'w', encoding='utf-8').write(
    'Ürün;Marka / Model;Adet\n'
    'Thermoplastic safety padlock red;Master Lock 410RED;10\n'
    'Universal miniature circuit breaker lockout;Master Lock S2394;5\n'
    'Ball valve lockout 1/2"-2";-;2\n')
print('ok')

# 11) Çerçeveli tablo, satır çizgisi yok; tabloda "YANIT SÜRESİ" ticari satırı; sol üstte madde işaretli istek kutusu,
#     sağda adres kutusu; ürün tanımında "Ürün kodu:", talep numarası, renk çelişkisi ve ambalaj ifadesi. KURGUSAL içerik.
c = canvas.Canvas(os.path.join(D, 'cerceveli-tedarikci.pdf'), pagesize=A4)
W, Hh = A4
c.setFont('DVB', 22); c.drawString(40, Hh - 50, 'KURGUPARTS')
c.setFont('DV', 8)
for i, t in enumerate(['Tekliflerinizde aşağıdaki bilgileri bulundurmanız önemlidir:', '– gönderi masrafları,', '– Minimum sipariş miktarı,', '– Teslimat süresi,', '– Temsilci indirimi,',
                       '– Bire bir talep ettiğimiz referansları sunmuyorsanız, sunduğunuz', 'referansların istenilen malzeme ile birebir aynı olduğunu temin ediniz.']):
    c.drawString(40, Hh - 80 - i * 11, t)
c.setFont('DVB', 8); c.drawString(300, Hh - 80, 'KURGUPARTS'); c.setFont('DV', 8); c.drawString(300, Hh - 91, 'Kurgu Endüstriyel'); c.drawString(300, Hh - 102, '34000 İSTANBUL')
c.rect(40, Hh - 190, 140, 28); c.setFont('DVB', 8); c.drawString(70, Hh - 172, 'FİYAT TALEBİ'); c.setFont('DV', 8); c.drawString(78, Hh - 184, 'KP1234')
c.rect(190, Hh - 190, 80, 28); c.drawString(210, Hh - 172, 'TARİH'); c.drawString(205, Hh - 184, '20.12.2026')
c.drawString(290, Hh - 172, 'TEMSİLCİ : '); c.drawString(380, Hh - 172, 'Ayşe YILMAZ'); c.drawString(290, Hh - 184, 'E-POSTA : '); c.drawString(380, Hh - 184, 'ayse.yilmaz@kurguparts.example')
# tablo: dış çerçeve + başlık çizgisi + dikey sütun çizgileri; satırlar arasında çizgi yok
x = [30, 90, 330, 370, 410, 460, 500, 565]; top = Hh - 210; hb = top - 16; bot = top - 260
c.rect(x[0], bot, x[-1] - x[0], top - bot); c.line(x[0], hb, x[-1], hb)
for xx in x[1:-1]: c.line(xx, bot, xx, top)
c.setFont('DVB', 7.5)
for xx, t in zip(x, ['REFERANS', 'TANIM', 'MİKTAR', 'BİRİM', 'BİRİM FİYAT', 'TUTAR', 'TEMİN SÜRESİ']): c.drawString(xx + 3, top - 11, t)
c.setFont('DV', 8)
c.drawString(33, hb - 14, 'BDG12')
for i, t in enumerate(['Ürün kodu:BDG12', 'SARI GÜVENLİK KİLİDİ / KELEPÇE İÇ', 'BOŞLUĞU:38MM, RENK:MAVİ, KANCA TİPİ:NAYLON,', 'GÖVDE: İLETKEN OLMAYAN PA / BOSHI SAFETY', '1 AD = 1 SET = 3 PARÇA (KİLİT+2 ANAHTAR)', 'Fiyat talebimiz:KP1234']):
    c.drawString(94, hb - 14 - i * 10, t)
c.drawString(334, hb - 14, '6'); c.drawString(374, hb - 14, 'ADET')
c.drawString(33, hb - 120, 'YANIT SÜRESİ'); c.drawString(94, hb - 120, 'YANIT SÜRESİ: 24 saat içinde lütfen'); c.drawString(334, hb - 120, '1')
c.setFont('DV', 7.5); c.drawString(60, bot - 30, 'Son kullanıcı olmadığımız için en uygun temsilci fiyatlarınızı rica ederiz. Saygılar')
c.drawString(40, 40, 'Kurgu Endüstriyel Yedek Parça Tedarik Sanayi ve Ticaret Limited Şirketi - Tel.: 0212 000 00 00')
c.save()
print('ok11')
