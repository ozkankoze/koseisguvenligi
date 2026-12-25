#!/usr/bin/env python3
"""Teklif talebi formunu ana sayfaya ve /teklif-al/ sayfasına aynı biçimde yerleştirir.
İşaretler: <!--talep-form--> ... <!--/talep-form-->. talep.js / talep.css için ?v= içerik özetini günceller.
Çalıştırma: python3 tools/talep_form.py"""
import hashlib, pathlib, re

KOK = pathlib.Path(__file__).resolve().parent.parent
SAYFALAR = [KOK / 'index.html', KOK / 'teklif-al' / 'index.html']

# Google Ads dönüşüm etiketi (AW-18368487204/<ETİKET>). Boşken dönüşüm gönderilmez.
# Yalnızca çerez onayı veren ziyaretçide, yalnızca "talep gönderildi" olayı gider; müşteri bilgisi/belgesi gönderilmez.
ADS_DONUSUM = ''
# Açık rıza bölümü: KVKK uzmanı, işlemenin açık rızaya dayanması GEREKTİĞİNE karar verirse True yapılır.
# Kurul İlke Kararı 2026/347: başka hukuki sebebe dayanılıyorsa açık rıza metni sunulmamalıdır; bu nedenle varsayılan kapalı.
ACIK_RIZA = False
ACIK_RIZA_METNI = ('<b>Açık rıza (isteğe bağlı):</b> [UZMAN METNİ — işleme amacı ve aktarım burada açıkça yazılmalı]. '
                   'Rıza vermemeniz talebinizin alınmasını etkilemez; rızanızı dilediğiniz zaman geri alabilirsiniz.')

FORM = '''<!--talep-form-->
<form class="tf" id="talepForm" novalidate data-talep data-ads="{ADS}">
<div class="tf-drop" id="tfDrop">
<input class="vh" id="tfDosya" type="file" multiple accept=".pdf,.xlsx,.csv,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,image/jpeg,image/png,image/webp">
<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 18v-6M9 15l3-3 3 3"/></svg>
<label for="tfDosya"><b>Talep listenizi yükleyin</b><span>PDF, Excel veya ürün fotoğrafı · dosyayı buraya sürükleyin ya da <u>seçin</u></span></label>
<small>En fazla 5 dosya, toplam 4 MB · PDF, XLSX, CSV, JPG, PNG, WebP</small>
</div>
<ul class="tf-list" id="tfListe" aria-live="polite"></ul>
<div class="tf-sepet" id="tfSepet" hidden><label><input type="checkbox" id="tfSepetEkle" checked> <span>Teklif sepetimdeki <b id="tfSepetN">0</b> ürünü de talebe ekle</span></label></div>
<div class="tf-grid">
<div class="tf-f"><label for="tfFirma">Firma adı</label><input id="tfFirma" name="firma" autocomplete="organization" maxlength="160" required></div>
<div class="tf-f"><label for="tfYetkili">Yetkili adı soyadı</label><input id="tfYetkili" name="yetkili" autocomplete="name" maxlength="120" required></div>
<div class="tf-f"><label for="tfTel">Telefon</label><input id="tfTel" name="telefon" type="tel" autocomplete="tel" inputmode="tel" maxlength="24" placeholder="05xx xxx xx xx" required></div>
<div class="tf-f"><label for="tfEposta">E-posta</label><input id="tfEposta" name="eposta" type="email" autocomplete="email" inputmode="email" maxlength="160" required></div>
<div class="tf-f tf-tam"><label for="tfAciklama">Açıklama <small>(isteğe bağlı: teslim yeri, istenen tarih, marka/model)</small></label><textarea id="tfAciklama" name="aciklama" rows="3" maxlength="3000"></textarea></div>
</div>
<div class="tf-hp" aria-hidden="true"><label for="tfWeb">Web sitesi</label><input id="tfWeb" name="web" tabindex="-1" autocomplete="off"></div>
<label class="tf-kvkk"><input type="checkbox" id="tfKvkk" name="kvkk" required> <span>Teklif talebine ilişkin <a href="/kvkk/#teklif-talebi" target="_blank" rel="noopener">KVKK Aydınlatma Metni</a>'ni okudum ve bilgi edindim.</span></label>
{ACIK_RIZA}
<p class="tf-hata" id="tfHata" role="alert" hidden></p>
<div class="tf-gonder"><button class="btn red" type="submit" id="tfBtn">Teklif talebini gönder</button>
<div class="tf-ilerleme" id="tfIlerleme" hidden><span><i id="tfBar"></i></span><small id="tfDurum">Yükleniyor…</small></div></div>
<p class="note tf-bilgi">Talebiniz ekibimiz tarafından incelenir. Fiyat ve ürün önerileri yalnızca inceleme sonrası size iletilir; belgeleriniz yalnızca teklif hazırlığında kullanılır.</p>
</form>
<div class="tf-ok" id="tfOk" hidden tabindex="-1">
<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m7.5 12.5 3 3 6-6.5"/></svg>
<h3>Talebiniz alındı</h3>
<p>Talep referans numaranız:</p>
<p class="tf-ref"><b id="tfRef"></b><button class="lnkbtn" type="button" id="tfKopya">Kopyala</button></p>
<p class="note">Bu numarayı not alın; bizimle iletişimde kullanabilirsiniz. Ekibimiz talebinizi inceleyip en kısa sürede size dönüş yapacak. Fiyat ve ürün önerileri inceleme sonrasında iletilir.</p>
<div class="cta"><a class="btn wa2" id="tfWa" href="https://wa.me/905422371283">WhatsApp'tan yazın</a><button class="btn ghost" type="button" id="tfYeni">Yeni talep oluştur</button></div>
</div>
<!--/talep-form-->'''


def ozet(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()[:8]


def form_html():
    riza = ('<div class="tf-riza"><p class="tf-riza-b">Açık Rıza Beyanı</p><label class="tf-kvkk"><input type="checkbox" id="tfRiza" name="acik_riza"> '
            f'<span>{ACIK_RIZA_METNI}</span></label></div>') if ACIK_RIZA else ''
    return FORM.replace('{ACIK_RIZA}\n', riza + ('\n' if riza else '')).replace('{ADS}', ADS_DONUSUM)


def kvkk_kontrol():
    t = (KOK / 'kvkk' / 'index.html').read_text(encoding='utf-8')
    if 'KVKK-KARAR' in t:
        raise SystemExit('KVKK metninde karar bekleyen alanlar var (KVKK-KARAR). Hukuki onay tamamlanmadan yayın yapılamaz.')


def main():
    css, js = ozet(KOK / 'assets' / 'talep.css'), ozet(KOK / 'assets' / 'talep.js')
    form = form_html()
    for s in SAYFALAR:
        t = s.read_text(encoding='utf-8')
        t2 = re.sub(r'<!--talep-form-->.*?<!--/talep-form-->', lambda m: form, t, flags=re.S)
        t2 = re.sub(r'/assets/talep\.css\?v=[0-9a-f]+', f'/assets/talep.css?v={css}', t2)
        t2 = re.sub(r'/assets/talep\.js\?v=[0-9a-f]+', f'/assets/talep.js?v={js}', t2)
        if '<!--talep-form-->' not in t2:
            raise SystemExit(f'işaret yok: {s}')
        if t2 != t:
            s.write_text(t2, encoding='utf-8')
            print('güncellendi:', s.relative_to(KOK))


if __name__ == '__main__':
    main()
