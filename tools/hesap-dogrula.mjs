// Teklif hesabının bağımsız doğrulaması: node tools/hesap-dogrula.mjs > /tmp/hesap.json && python3 tools/hesap-dogrula.py /tmp/hesap.json
import { hesapla } from '../yonetim/js/hesap.js';
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
const sec = a => a[Math.floor(rnd() * a.length)];
const out = [];
for (let n = 0; n < 3000; n++) {
  const items = Array.from({ length: 1 + Math.floor(rnd() * 8) }, () => ({ qty: sec(['1', '2', '19', '0.5', '1.25', '1000', '7.33']), unit_price: sec(['0.0001', '0.3333', '2', '5.5', '7.50', '19.9999', '1234.5678', '0.01']), discount_pct: sec(['0', '0', '12.5', '7', '33.33', '100', '0.01']) }));
  const t = { vat_rate: sec(['20', '10', '1', '0', '18']), vat_mode: sec(['haric', 'dahil']), discount_pct: sec(['0', '0', '7', '12.5', '99.99']), dealer_discount_pct: sec(['0', '0', '5', '2.5', '15']), shipping_cost: sec([null, '0', '12.30', '0.01', '250']) };
  const h = hesapla(items, t);
  out.push({ items, t, h: { satirlar: h.satirlar.map(x => x.tutar), genel: h.genelIskonto, bayi: h.bayiIskonto, nakliye: h.nakliye, matrah: h.matrah, kdv: h.kdv, toplam: h.toplam } });
}
process.stdout.write(JSON.stringify(out));
