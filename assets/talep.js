/* Teklif talebi yükleme formu — dosyalar yalnızca sunucudaki korumalı veritabanına gider. */
(()=>{
const f=document.getElementById('talepForm');if(!f)return;
const $=id=>document.getElementById(id);
const MAXN=5,MAXB=4*1024*1024,MAXT=4.1*1024*1024,GORSEL_PX=2000;
const TUR={pdf:'PDF',xlsx:'Excel',csv:'CSV',jpg:'Görsel',jpeg:'Görsel',png:'Görsel',webp:'Görsel'};
const t0=Date.now();
let dosyalar=[];// {ad, blob, tur, hata, url}
const uzanti=n=>(String(n).toLowerCase().match(/\.([a-z0-9]+)$/)||[])[1]||'';
const boyut=n=>n>=1048576?(n/1048576).toFixed(1).replace('.',',')+' MB':Math.max(1,Math.round(n/1024))+' KB';
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ls=k=>{try{return JSON.parse(localStorage.getItem(k))}catch(e){return null}};

/* iletişim bilgilerini sepetten doldur */
const il=ls('koseIletisim')||{};
if(il.ff&&!$('tfFirma').value)$('tfFirma').value=String(il.ff).slice(0,160);
if(il.fa&&!$('tfYetkili').value)$('tfYetkili').value=String(il.fa).slice(0,120);
if(il.ft&&!$('tfTel').value)$('tfTel').value=String(il.ft).slice(0,24);
const sepet=()=>{const c=ls('koseSepet');return Array.isArray(c)?c.filter(i=>i&&i.code):[]};
const sepetGoster=()=>{const n=sepet().length;$('tfSepet').hidden=!n;$('tfSepetN').textContent=n};
sepetGoster();addEventListener('pageshow',sepetGoster);

/* görseller: yeniden kodlanır (konum/EXIF bilgisi atılır, boyut küçülür) */
async function gorselHazirla(file){
 try{
  const bmp=await createImageBitmap(file,{imageOrientation:'from-image'});
  const k=Math.min(1,GORSEL_PX/Math.max(bmp.width,bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*k);c.height=Math.round(bmp.height*k);
  const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(bmp,0,0,c.width,c.height);bmp.close&&bmp.close();
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.86));
  if(blob&&blob.size)return{blob,ad:file.name.replace(/\.[^.]+$/,'')+'.jpg'};
 }catch(e){}
 return{blob:file,ad:file.name};
}
async function ekle(liste){
 for(const file of liste){
  if(dosyalar.length>=MAXN){hata(`En fazla ${MAXN} dosya yükleyebilirsiniz.`);break}
  const u=uzanti(file.name);
  const d={ad:file.name,blob:file,tur:u,hata:''};
  if(!TUR[u])d.hata='Desteklenmeyen dosya türü (PDF, XLSX, CSV, JPG, PNG, WebP).';
  else if(['jpg','jpeg','png','webp'].includes(u)){const g=await gorselHazirla(file);d.blob=g.blob;d.ad=g.ad;d.url=URL.createObjectURL(d.blob)}
  if(!d.hata&&d.blob.size>MAXB)d.hata='Dosya 4 MB sınırını aşıyor.';
  if(!d.hata&&!d.blob.size)d.hata='Dosya boş.';
  dosyalar.push(d);
 }
 ciz();
}
function ciz(){
 const top=dosyalar.filter(d=>!d.hata).reduce((s,d)=>s+d.blob.size,0);
 $('tfListe').innerHTML=dosyalar.map((d,i)=>`<li class="${d.hata?'err':''}"><span class="ic">${d.url?`<img src="${d.url}" alt="">`:esc(TUR[d.tur]||'?')}</span><span class="ad"><b title="${esc(d.ad)}">${esc(d.ad)}</b><small>${d.hata?esc(d.hata):`${TUR[d.tur]} · ${boyut(d.blob.size)}`}</small></span><button class="x" type="button" data-sil="${i}" aria-label="${esc(d.ad)} dosyasını kaldır">×</button></li>`).join('')
  +(dosyalar.length?`<li style="border:0;padding:0 2px;display:block"><small class="note">${dosyalar.filter(d=>!d.hata).length} dosya · toplam ${boyut(top)} / 4 MB</small></li>`:'');
}
$('tfListe').addEventListener('click',e=>{const b=e.target.closest('[data-sil]');if(!b)return;const d=dosyalar.splice(+b.dataset.sil,1)[0];d&&d.url&&URL.revokeObjectURL(d.url);ciz();hata('')});
$('tfDosya').addEventListener('change',e=>{ekle([...e.target.files]);e.target.value=''});
const dz=$('tfDrop');
['dragenter','dragover'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.add('on')}));
['dragleave','drop'].forEach(t=>dz.addEventListener(t,e=>{e.preventDefault();dz.classList.remove('on')}));
dz.addEventListener('drop',e=>ekle([...(e.dataTransfer?.files||[])]));

/* hata gösterimi */
function hata(m){const h=$('tfHata');h.textContent=m;h.hidden=!m;if(m)h.scrollIntoView({block:'nearest',behavior:'smooth'})}
const ALAN={firma:'tfFirma',yetkili:'tfYetkili',telefon:'tfTel',eposta:'tfEposta',aciklama:'tfAciklama'};
function alanHata(fields){
 f.querySelectorAll('.fe').forEach(x=>x.remove());f.querySelectorAll('[aria-invalid]').forEach(x=>x.removeAttribute('aria-invalid'));
 f.querySelector('.tf-kvkk').classList.remove('err');let ilk=null;
 for(const[k,m]of Object.entries(fields||{})){
  if(k==='kvkk'){f.querySelector('.tf-kvkk').classList.add('err');ilk=ilk||$('tfKvkk');continue}
  const el=$(ALAN[k]);if(!el)continue;el.setAttribute('aria-invalid','true');
  const s=document.createElement('span');s.className='fe';s.id=el.id+'E';s.textContent=m;el.after(s);el.setAttribute('aria-describedby',s.id);ilk=ilk||el;
 }
 if(ilk)ilk.focus();
}
f.addEventListener('input',e=>{const el=e.target;if(el.id==='tfKvkk'){if(el.checked)f.querySelector('.tf-kvkk').classList.remove('err');return}
 if(el.getAttribute('aria-invalid')){el.removeAttribute('aria-invalid');el.removeAttribute('aria-describedby');const fe=$(el.id+'E');fe&&fe.remove()}});
$('tfKvkk').addEventListener('change',e=>{if(e.target.checked)f.querySelector('.tf-kvkk').classList.remove('err')});
function yereldeDogrula(){
 const v=id=>$(id).value.trim(),e={};
 if(v('tfFirma').length<2)e.firma='Firma adını yazın.';
 if(!/\S+\s+\S+/.test(v('tfYetkili')))e.yetkili='Ad ve soyadı birlikte yazın.';
 const t=v('tfTel').replace(/\D/g,'');if(t.length<10||t.length>13)e.telefon='Geçerli bir telefon numarası yazın.';
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('tfEposta')))e.eposta='Geçerli bir e-posta adresi yazın.';
 if(!$('tfKvkk').checked)e.kvkk='Onay gerekli.';
 return e;
}

/* gönderim */
f.addEventListener('submit',async e=>{
 e.preventDefault();hata('');
 const e1=yereldeDogrula();alanHata(e1);
 if(Object.keys(e1).length)return hata(e1.kvkk&&Object.keys(e1).length===1?'Devam etmek için KVKK Aydınlatma Metni onayını işaretleyin.':'Lütfen işaretli alanları kontrol edin.');
 const gecerli=dosyalar.filter(d=>!d.hata);
 if(dosyalar.some(d=>d.hata))return hata('Hatalı dosyaları kaldırıp tekrar deneyin.');
 const sp=$('tfSepetEkle').checked?sepet().slice(0,100).map(i=>({code:i.code,name:i.name,q:i.q,note:i.note})):[];
 if(!gecerli.length&&!sp.length)return hata('Lütfen talep listenizi (PDF, Excel) veya ürün fotoğrafını yükleyin.');
 const top=gecerli.reduce((s,d)=>s+d.blob.size,0);if(top>MAXT)return hata('Dosyalar toplamda 4 MB sınırını aşıyor. Bazılarını kaldırın veya daha küçük dosya gönderin.');
 const form={firma:$('tfFirma').value.trim(),yetkili:$('tfYetkili').value.trim(),telefon:$('tfTel').value.trim(),eposta:$('tfEposta').value.trim(),aciklama:$('tfAciklama').value.trim(),kvkk:$('tfKvkk').checked,acik_riza:!!($('tfRiza')&&$('tfRiza').checked),web:$('tfWeb').value,t0};
 const bas=new TextEncoder().encode(JSON.stringify({form,sepet:sp,files:gecerli.map(d=>({name:d.ad,size:d.blob.size}))}));
 const n=new Uint8Array(4);new DataView(n.buffer).setUint32(0,bas.length);
 const govde=new Blob([n,bas,...gecerli.map(d=>d.blob)]);
 const btn=$('tfBtn');btn.disabled=true;btn.textContent='Gönderiliyor…';$('tfIlerleme').hidden=false;$('tfBar').style.width='0';
 try{
  const r=await new Promise((ok,no)=>{
   const x=new XMLHttpRequest();x.open('POST','/api/teklif-talebi');x.setRequestHeader('Content-Type','application/octet-stream');x.setRequestHeader('X-Kose-Talep','1');x.timeout=90000;
   x.upload.onprogress=p=>{if(p.lengthComputable){const y=Math.round(p.loaded/p.total*100);$('tfBar').style.width=y+'%';$('tfDurum').textContent=y<100?`Yükleniyor… %${y}`:'Talep işleniyor…'}};
   x.onload=()=>{let j={};try{j=JSON.parse(x.responseText)}catch(e){}ok({s:x.status,j})};
   x.onerror=()=>no(new Error('Bağlantı kurulamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.'));
   x.ontimeout=()=>no(new Error('İstek zaman aşımına uğradı. Lütfen tekrar deneyin.'));
   x.send(govde);
  });
  if(r.s===200&&r.j.ref)return basarili(r.j.ref);
  if(r.j.fields)alanHata(r.j.fields);
  hata(r.j.error||(r.s===413?'Dosyalar toplamda 4 MB sınırını aşıyor.':'Talep gönderilemedi. Lütfen tekrar deneyin veya bizi arayın: 0542 237 12 83'));
 }catch(err){hata(err.message)}
 finally{btn.disabled=false;btn.textContent='Teklif talebini gönder';$('tfIlerleme').hidden=true}
});
function basarili(ref){
 try{const c=ls('koseIletisim')||{};localStorage.setItem('koseIletisim',JSON.stringify({...c,fa:c.fa||$('tfYetkili').value.trim(),ff:c.ff||$('tfFirma').value.trim(),ft:c.ft||$('tfTel').value.trim()}))}catch(e){}
 $('tfRef').textContent=ref;
 $('tfWa').href='https://wa.me/905422371283?text='+encodeURIComponent(`Merhaba, web sitenizden ${ref} referans numaralı teklif talebini gönderdim.`);
 f.hidden=true;const ok=$('tfOk');ok.hidden=false;ok.focus();ok.scrollIntoView({block:'center',behavior:'smooth'});
 dosyalar.forEach(d=>d.url&&URL.revokeObjectURL(d.url));dosyalar=[];ciz();
 donusum();
}
/* Google Ads dönüşümü: yalnızca çerez onayı verilmişse ve etiket tanımlıysa; yalnızca "talep gönderildi" olayı.
   Müşteri adı, firma, telefon, e-posta, referans numarası veya belge reklam sistemine GÖNDERİLMEZ. */
function donusum(){
 const l=f.dataset.ads;let c=null;try{c=localStorage.getItem('koseCerez')}catch(e){}
 if(!l||c!=='1'||typeof window.gtag!=='function')return;
 try{gtag('event','conversion',{send_to:'AW-18368487204/'+l})}catch(e){}
}

/* mobil: yazarken alt menü ve çerez bildirimi alanı kapatmasın; odaklanan alan görünür alana kaydırılır */
const YAZ='input:not([type=checkbox]):not([type=file]):not([type=hidden]),textarea';
let yazT;
f.addEventListener('focusin',e=>{
 if(e.target.matches(YAZ)){clearTimeout(yazT);document.body.classList.add('tf-yaz')}
 setTimeout(()=>gorunurYap(e.target),320);
});
f.addEventListener('focusout',e=>{if(e.target.matches(YAZ)){clearTimeout(yazT);yazT=setTimeout(()=>{if(!f.contains(document.activeElement)||!document.activeElement.matches(YAZ))document.body.classList.remove('tf-yaz')},150)}});
function gorunurYap(el){
 if(!el||!el.getBoundingClientRect)return;
 const hedef=el.type==='checkbox'?el.closest('label')||el:el;
 const vv=window.visualViewport;let alt=vv?vv.height+vv.offsetTop:innerHeight,ust=0;
 for(const s of ['#cerez','.mbar']){const o=document.querySelector(s);if(!o)continue;const r=o.getBoundingClientRect();if(r.height&&getComputedStyle(o).display!=='none'&&getComputedStyle(o).visibility!=='hidden')alt=Math.min(alt,r.top)}
 const h=document.querySelector('header.site');if(h){const r=h.getBoundingClientRect();if(getComputedStyle(h).position!=='static'&&r.top<=0)ust=Math.max(ust,r.bottom)}
 const r=hedef.getBoundingClientRect();
 if(r.bottom>alt-12)scrollBy({top:r.bottom-(alt-12),behavior:'smooth'});else if(r.top<ust+8)scrollBy({top:r.top-(ust+8),behavior:'smooth'});
}

$('tfKopya').addEventListener('click',async()=>{const b=$('tfKopya');try{await navigator.clipboard.writeText($('tfRef').textContent);b.textContent='Kopyalandı'}catch(e){b.textContent='Seçip kopyalayın'}setTimeout(()=>b.textContent='Kopyala',2000)});
$('tfYeni').addEventListener('click',()=>{$('tfOk').hidden=true;f.hidden=false;$('tfAciklama').value='';$('tfKvkk').checked=false;sepetGoster();$('tfDosya').focus()});
})();
