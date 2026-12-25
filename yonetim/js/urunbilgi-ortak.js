// Ürün bilgi tabanı: özellik adları ve değer biçimlendirme (sunucuyla aynı tanımlar)
import { OZELLIKLER, degerYaz } from './ortak/ozellik.js';
import { AILELER } from './ortak/sozluk.js';
export const OZAD = Object.fromEntries(Object.entries(OZELLIKLER).map(([k, v]) => [k, v.ad]));
export const ozDeger = (k, v) => degerYaz(k, v);
export const AILE_AD = Object.fromEntries(Object.entries(AILELER).map(([k, v]) => [k, v.ad]));
export { OZELLIKLER, AILELER };
