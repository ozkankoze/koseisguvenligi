"""Kurgusal taranmış talep listesi (yalnızca görüntü içeren PDF) — yerel OCR testi için."""
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import os, random
random.seed(7)
D = os.path.dirname(os.path.abspath(__file__))
W, H = 1654, 2339  # A4 @ 200 dpi
im = Image.new('L', (W, H), 250)
d = ImageDraw.Draw(im)
f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 40)
fb = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 46)
d.text((140, 160), 'MALZEME TALEP LİSTESİ (örnek, kurgusal)', font=fb, fill=20)
rows = [('Kod', 'Açıklama', 'Adet'), ('BD-G01-RED', 'Kırmızı emniyet asma kilidi', '10'), ('BD-D01', 'Şalter kilitleme ekipmanı', '4'),
        ('BD-F01', 'Vana kilidi', '2'), ('BD-K01', 'Çoklandırıcı', '6')]
y = 320
for i, (a, b, c) in enumerate(rows):
    font = fb if i == 0 else f
    d.text((140, y), a, font=font, fill=25); d.text((560, y), b, font=font, fill=25); d.text((1360, y), c, font=font, fill=25)
    y += 90
im = im.rotate(0.6, fillcolor=250, resample=Image.BICUBIC).filter(ImageFilter.GaussianBlur(0.6))
px = im.load()
for _ in range(9000):
    x, yy = random.randrange(W), random.randrange(H); px[x, yy] = random.choice((180, 210, 120))
im.convert('RGB').save(os.path.join(D, 'taranmis-talep.pdf'), 'PDF', resolution=200)
print('ok')
