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
