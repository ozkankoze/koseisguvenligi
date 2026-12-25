"""Teklif hesabını (satır iskontosu → genel iskonto → bayi indirimi → nakliye → KDV) Python Decimal ile bağımsız hesaplar
ve hesap.js sonuçlarıyla karşılaştırır. Kullanım: node tools/hesap-dogrula.mjs > /tmp/hesap.json && python3 tools/hesap-dogrula.py /tmp/hesap.json"""
import json, sys
from decimal import Decimal as D, ROUND_HALF_UP
def yuv(x): return int(x.quantize(D('1'), rounding=ROUND_HALF_UP))
cases = json.load(open(sys.argv[1])); hata = 0
for c in cases:
    sat = [yuv(D(i['qty']) * D(i['unit_price']) * (D(1) - D(i['discount_pct']) / 100) * 100) for i in c['items']]
    brut = sum(sat); t = c['t']
    genel = yuv(D(brut) * D(t['discount_pct']) / 100)
    bayi = yuv(D(brut - genel) * D(t['dealer_discount_pct']) / 100)
    nak = yuv(D(t['shipping_cost'] or '0') * 100)
    net = brut - genel - bayi + nak; v = D(t['vat_rate'])
    if t['vat_mode'] == 'dahil': top = net; matrah = yuv(D(net) * 100 / (100 + v)); kdv = top - matrah
    else: matrah = net; kdv = yuv(D(net) * v / 100); top = matrah + kdv
    ref = {'satirlar': sat, 'genel': genel, 'bayi': bayi, 'nakliye': nak, 'matrah': matrah, 'kdv': kdv, 'toplam': top}
    if ref != c['h']:
        hata += 1
        if hata < 5: print('FARK', c['t'], c['items'], ref, c['h'])
print(f'vaka {len(cases)}, fark {hata}')
sys.exit(1 if hata else 0)
