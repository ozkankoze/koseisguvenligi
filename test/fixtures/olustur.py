# Test için örnek müşteri talep listeleri üretir (XLSX, PDF, CSV). Kurgusal; gerçek müşteri verisi içermez.
import os, openpyxl
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
D = os.path.dirname(os.path.abspath(__file__))

# 1) Hisar Makina listesi (başlıklı Excel)
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Talep'
ws.append(['Hisar Makina – EKED malzeme talebi']); ws.append([])
ws.append(['Sıra', 'Ürün Kodu', 'Açıklama', 'Miktar', 'Birim'])
rows = [('BD-D01', 'POS minyatür sigorta kilidi', 2), ('BD-D02', 'PIS minyatür sigorta kilidi', 2), ('BD-F01', 'Ayarlanabilir küresel vana kilidi', 2),
        ('BD-D24W', 'Üniversal MCB kilidi (beyaz)', 2), ('BD-D43', 'Büyük fiş kilitleme kutusu', 1), ('BD-K45', 'İletken olmayan çoklandırıcı 3 mm', 2),
        ('BD-G01-RED', 'Çelik çene emniyet asma kilidi 38 mm kırmızı', 8)]
for i, (c, a, q) in enumerate(rows, 1): ws.append([i, c, a, q, 'Adet'])
ws.append([]); ws.append(['', '', 'Toplam', 19, ''])
wb.save(os.path.join(D, 'hisar-talep.xlsx'))

# 2) Karışık liste: rakip kodları, kodsuz açıklamalar, ölçü/malzeme farkları
wb = openpyxl.Workbook(); ws = wb.active
ws.append(['Malzeme Kodu', 'Malzeme Adı', 'Adet'])
for r in [
    ('S31', 'Brady emniyet asma kilidi 38 mm çelik gövde kırmızı', 10),
    ('', 'Kelebek vana kilidi DN100', 4),
    ('', 'Küresel vana kilitleme cihazı DN50', 3),
    ('410RED', 'Master Lock plastik gövdeli asma kilit', 6),
    ('G01-RED', 'Emniyet asma kilidi kırmızı', 5),
    ('BD-G01-RED', 'Emniyet asma kilidi alüminyum 76 mm mavi', 2),
    ('', 'Grup kilitleme kutusu', 1),
    ('XK-9999', 'Hidrolik pres kalıp kızağı', 1),
    ('', 'Kilitleme istasyonu 10 kilitli', 1),
    ('', 'Uyarı etiketi kilitlemeyin', 50),
]: ws.append(list(r))
wb.save(os.path.join(D, 'karisik-talep.xlsx'))

# 3) PDF talep (metin içeren)
pdfmetrics.registerFont(TTFont('DV', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'))
c = canvas.Canvas(os.path.join(D, 'talep.pdf'), pagesize=A4)
c.setFont('DV', 13); c.drawString(50, 800, 'SATIN ALMA TALEBİ – Örnek Gıda A.Ş.')
c.setFont('DV', 9); y = 760
for col, x in [('No', 50), ('Kod', 80), ('Açıklama', 170), ('Miktar', 470), ('Birim', 520)]: c.drawString(x, y, col)
y -= 18
for i, (k, a, q) in enumerate([('BD-G11-RED', 'Naylon kilit kollu emniyet asma kilidi', 12), ('BD-K01', 'Çelik çoklandırıcı', 4),
                               ('', 'Şalter kilidi büyük MCCB', 3), ('BD-L01', 'Kablolu kilitleme cihazı', 2), ('BD-ZZ99', 'Tanımsız ürün', 1)], 1):
    c.drawString(50, y, str(i)); c.drawString(80, y, k); c.drawString(170, y, a); c.drawString(470, y, str(q)); c.drawString(520, y, 'Adet'); y -= 16
c.drawString(50, y - 20, 'Toplam kalem: 5'); c.save()

# 4) CSV
open(os.path.join(D, 'talep.csv'), 'w', encoding='utf-8').write('Kod;Açıklama;Adet\nBD-D01;POS sigorta kilidi;3\nBD-F01;Küresel vana kilidi;"2"\n;Pnömatik bağlantı kilidi;1\n')
print('ok')
