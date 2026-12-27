import { html, useApi, Sayfa, Yukleniyor, Hata, Durum, tarihYaz, zamanYaz, I, Bos } from './ui.js';
import { paraYaz, DURUM_AD, PARA_BIRIMLERI } from './hesap.js';

export const ISLEM_AD = {
  video_eklendi: 'Video eklendi', video_guncellendi: 'Video güncellendi', video_kapak: 'Video kapağı değişti', video_dosyasi_yuklendi: 'Video dosyası yüklendi', video_onaylandi: 'Video uzman onayı kaydedildi', video_onayi_kaldirildi: 'Video onayı kaldırıldı',
  video_yayinlandi: 'Video yayınlandı', video_yayindan_kaldirildi: 'Video yayından kaldırıldı', video_silindi: 'Video silindi', video_site_guncelleme: 'Site güncellemesi istendi',
  eslestirme_ogrenildi: 'Eşleştirme öğrenildi', ogrenilen_eslestirme_duzenlendi: 'Öğrenilen eşleştirme düzenlendi', ogrenilen_eslestirme_silindi: 'Öğrenilen eşleştirme silindi',
  musteri_eklendi: 'Müşteri eklendi', musteri_guncellendi: 'Müşteri güncellendi', musteri_silindi: 'Müşteri silindi', iletisim_eklendi: 'İletişim kaydı eklendi',
  teklif_olusturuldu: 'Teklif oluşturuldu', teklif_guncellendi: 'Teklif güncellendi', teklif_durumu: 'Teklif durumu değişti', teklif_takip: 'Takip tarihi ayarlandı',
  teklif_kopyalandi: 'Teklif kopyalandı', teklif_revize: 'Teklif revize edildi', teklif_silindi: 'Taslak teklif silindi',
  talep_yuklendi: 'Talep listesi yüklendi', talep_satiri_karari: 'Talep satırı karara bağlandı', talep_toplu_onay: 'Birebir eşleşmeler onaylandı',
  talep_teklife_donustu: 'Talep teklife dönüştürüldü', talep_guncellendi: 'Talep güncellendi', talep_dosyasi_indirildi: 'Talep dosyası indirildi',
  ayarlar_guncellendi: 'Ayarlar güncellendi', kullanici_eklendi: 'Kullanıcı eklendi', kullanici_guncellendi: 'Kullanıcı güncellendi',
  sifre_degisti: 'Şifre değiştirildi', yedek_indirildi: 'Yedek indirildi', yedek_geri_yuklendi: 'Yedek geri yüklendi',
  urun_bilgisi_duzeltildi: 'Ürün teknik bilgisi düzeltildi', urun_bilgisi_sifirlandi: 'Ürün düzeltmeleri kaldırıldı',
  yedek_alindi: 'Yedek alındı', gorsel_yuklendi: 'Teklif görseli yüklendi', sistem_testi: 'Sistem testi çalıştırıldı',
  giris: 'Giriş yapıldı', cikis: 'Çıkış yapıldı', giris_basarisiz: 'Başarısız giriş denemesi',
};
export const islemOzet = r => {
  const d = r.detail || {};
  return [d.number && (d.revision ? `${d.number}-R${d.revision}` : d.number), d.company, d.from && `${DURUM_AD[d.from] || d.from} → ${DURUM_AD[d.to] || d.to}`,
    d.filename, d.quote && `→ ${d.quote}`, d.satir != null && `${d.satir} satır`, d.email, d.kind && ({ otomatik: 'otomatik', elle: 'elle', geri_yukleme_oncesi: 'geri yükleme öncesi' }[d.kind]),
    d.gecti != null && (d.gecti ? 'tüm kontroller geçti' : `${(d.basarisiz || []).length} kontrol başarısız`)].filter(Boolean).join(' · ');
};
const link = r => !r.entity_id ? null : r.entity === 'teklif' ? `#/teklif/${r.entity_id}` : r.entity === 'musteri' ? `#/musteri/${r.entity_id}` : r.entity === 'talep' ? `#/talep/${r.entity_id}` : null;

const TAKIP_AD = { teklif: 'Takip tarihi', yanit_yok: 'Yanıt bekleniyor', sure: 'Süresi doluyor', musteri: 'Müşteri takibi' };

export function Pano() {
  const { loading, data: d, error, reload } = useApi('dashboard');
  const actions = html`<a class="btn" href="#/talepler">${I.talep} Talep yükle</a><a class="btn p" href="#/teklif/yeni">${I.arti} Yeni teklif</a>`;
  if (loading && !d) return html`<${Sayfa} title="Pano" actions=${actions}><${Yukleniyor} /></${Sayfa}>`;
  if (error) return html`<${Sayfa} title="Pano"><${Hata} e=${error} retry=${reload} /></${Sayfa}>`;
  const s = d.say;
  const kpi = (lbl, v, sub, c, href) => html`<a class="card kpi" href=${href} style=${`--c:${c}`}><small><i></i>${lbl}</small><b>${v}</b><span>${sub}</span></a>`;
  const paralar = PARA_BIRIMLERI.filter(p => d.tutarlar.some(t => t.currency === p));
  const tut = (p, g) => d.tutarlar.filter(t => t.currency === p && (!g || g.includes(t.grup))).reduce((a, t) => ({ n: a.n + t.adet, m: a.m + Number(t.matrah) }), { n: 0, m: 0 });
  const y = d.yedek;
  const gun = t => t ? (Date.now() - new Date(t)) / 864e5 : Infinity;
  const yedekUyari = y && y.ortam === 'uretim' && (gun(y.son_otomatik) > 2 ? 'Son 48 saatte otomatik yedek alınmadı. Ayarlar → Yedekleme bölümünden kontrol edin.'
    : gun(y.son_indirme) > 7 ? 'Son 7 günde bilgisayara yedek indirilmedi. Ayarlar → Yedekleme bölümünden güncel yedeği indirin.' : null);
  return html`<${Sayfa} title="Pano" crumb=${'Bugün · ' + tarihYaz(d.bugun)} actions=${actions}>
    ${yedekUyari && html`<a class="tag-ro" href="#/ayarlar" style="text-decoration:none">${I.uyari}<span>${yedekUyari}</span></a>`}
    ${y && y.ortam === 'test' && html`<div class="tag-ro">${I.uyari}<span>Test veritabanına bağlısınız; buradaki kayıtlar üretime aktarılmaz.</span></div>`}
    <div class="grid g5">
      ${kpi('Bugün gelen talepler', d.bugunTalep.length, d.bugunTalep.length ? d.bugunTalep.map(t => t.company || t.title).slice(0, 2).join(', ') : 'Yeni talep yok', '#1d5fd1', '#/talepler')}
      ${kpi('Hazırlanan teklifler', s.toplam, `Bu ay ${s.bu_ay} · taslak ${s.taslak}`, '#16171a', '#/teklifler')}
      ${kpi('Bekleyen teklifler', s.bekleyen, 'İletildi · değerlendirmede · revizyon', '#6d3fc9', '#/teklifler?d=bekleyen')}
      ${kpi('Onaylanan', s.onaylanan, s.toplam ? `Dönüşüm %${Math.round(100 * s.onaylanan / Math.max(1, s.onaylanan + s.reddedilen + s.bekleyen + s.suresi_dolan))}` : '—', '#137a3a', '#/teklifler?d=onaylandi')}
      ${kpi('Reddedilen', s.reddedilen, `Süresi dolan ${s.suresi_dolan}`, '#c8101c', '#/teklifler?d=reddedildi')}
    </div>

    <div class="split mt">
      <div>
        <div class="card">
          <div class="hd"><h2>Teklif tutarları</h2><span class="sp"></span><span class="small muted">KDV hariç · para birimleri ayrı</span></div>
          ${paralar.length ? html`<div class="tbl-wrap"><table class="tbl resp">
            <thead><tr><th>Para birimi</th><th class="r">Bekleyen</th><th class="r">Onaylanan</th><th class="r">Taslak</th><th class="r">Tümü</th></tr></thead>
            <tbody>${paralar.map(p => { const b = tut(p, ['bekleyen']), o = tut(p, ['onaylanan']), t = tut(p, ['taslak']), a = tut(p); return html`<tr>
              <td data-l="Para birimi"><b>${p === 'TRY' ? 'TL' : p}</b></td>
              <td class="r num" data-l="Bekleyen">${paraYaz(b.m, p)}<div class="small muted">${b.n} teklif</div></td>
              <td class="r num" data-l="Onaylanan" style="color:var(--ok)">${paraYaz(o.m, p)}<div class="small muted">${o.n} teklif</div></td>
              <td class="r num" data-l="Taslak">${paraYaz(t.m, p)}<div class="small muted">${t.n} teklif</div></td>
              <td class="r num" data-l="Tümü"><b>${paraYaz(a.m, p)}</b><div class="small muted">${a.n} teklif</div></td></tr>`; })}</tbody></table></div>
            <div class="bd small muted" style="border-top:1px solid var(--line-2)">Farklı para birimleri, güncel kur bilgisi girilmediği için tek bir toplamda birleştirilmez.</div>`
          : html`<${Bos} title="Henüz teklif yok"><div>İlk teklifinizi oluşturduğunuzda tutarlar burada görünür.</div></${Bos}>`}
        </div>

        <div class="card">
          <div class="hd"><h2>Son teklifler</h2><span class="sp"></span><a class="btn g s" href="#/teklifler">Tümü</a></div>
          ${d.sonTeklifler.length ? html`<div class="tbl-wrap"><table class="tbl resp"><tbody>${d.sonTeklifler.map(t => html`<tr class="click" onClick=${() => { location.hash = '#/teklif/' + t.id; }}>
            <td data-l="Teklif"><span class="code">${t.revision ? `${t.number}-R${t.revision}` : t.number}</span><div class="small muted">${tarihYaz(t.quote_date)}</div></td>
            <td data-l="Müşteri">${t.company}</td>
            <td data-l="Durum"><${Durum} s=${t.status} ad=${DURUM_AD[t.status]} /></td>
            <td class="r num" data-l="Tutar">${paraYaz(t.totals?.matrah || 0, t.currency)}<div class="small muted">+ KDV</div></td></tr>`)}</tbody></table></div>`
          : html`<${Bos} title="Teklif yok" />`}
        </div>
      </div>

      <div>
        <div class="card">
          <div class="hd"><h2>Takip edilmesi gerekenler</h2><span class="sp"></span><span class="badge">${d.takip.length}</span></div>
          ${d.takip.length ? html`<div>${d.takip.map(t => html`<a class="row" style="padding:11px 16px;border-bottom:1px solid var(--line-2);text-decoration:none;align-items:flex-start" href=${t.tur === 'musteri' ? `#/musteri/${t.customer_id}` : `#/teklif/${t.id}`}>
            <span style=${`color:${t.tarih && t.tarih < d.bugun ? 'var(--red)' : 'var(--warn)'};margin-top:2px`}>${I.zil}</span>
            <div style="min-width:0;flex:1"><b>${t.company}</b>${t.number && html` · <span class="code">${t.revision ? `${t.number}-R${t.revision}` : t.number}</span>`}
              <div class="small muted">${TAKIP_AD[t.tur]}${t.notu ? ' · ' + t.notu : ''}</div></div>
            <span class="small" style=${t.tarih && t.tarih < d.bugun ? 'color:var(--red);font-weight:650' : ''}>${tarihYaz(t.tarih)}</span></a>`)}</div>`
          : html`<${Bos} title="Bekleyen takip yok"><div>Teklif veya müşteriye takip tarihi eklediğinizde burada listelenir.</div></${Bos}>`}
        </div>

        <div class="card">
          <div class="hd"><h2>Bugün gelen talepler</h2></div>
          ${d.bugunTalep.length ? d.bugunTalep.map(t => html`<a class="row" style="padding:10px 16px;border-bottom:1px solid var(--line-2);text-decoration:none" href=${'#/talep/' + t.id}>
            <div style="flex:1;min-width:0"><b>${t.title || t.filename}</b><div class="small muted">${t.company || 'Müşteri seçilmedi'} · ${t.satir} satır</div></div><span class="small muted">${zamanYaz(t.created_at).split(' ')[1]}</span></a>`)
          : html`<div class="bd small muted">Bugün yüklenen talep listesi yok.</div>`}
        </div>

        <div class="card">
          <div class="hd"><h2>Son işlemler</h2><span class="sp"></span><a class="btn g s" href="#/gecmis">Tümü</a></div>
          <div class="bd"><ul class="tl">${d.sonIslemler.map(r => html`<li>${link(r) ? html`<a href=${link(r)} style="text-decoration:none"><b>${ISLEM_AD[r.action] || r.action}</b></a>` : html`<b>${ISLEM_AD[r.action] || r.action}</b>`}
            ${islemOzet(r) && html` · ${islemOzet(r)}`}<small>${zamanYaz(r.at)} · ${r.user_name || 'Sistem'}</small></li>`)}</ul>
          ${!d.sonIslemler.length && html`<span class="small muted">Henüz işlem yok.</span>`}</div>
        </div>
      </div>
    </div>
  </${Sayfa}>`;
}
