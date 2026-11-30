{
const $=id=>document.getElementById(id);
const PHONE='905422371283',MAIL='info@koseisguvenligi.com',KEY='koseSepet',CK='koseIletisim';
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ls={get(k,d){try{const v=JSON.parse(localStorage.getItem(k));return v==null?d:v}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
let cart=ls.get(KEY,[]);if(!Array.isArray(cart))cart=[];
cart=cart.filter(i=>i&&i.code).map(i=>({...i,q:Math.max(1,parseInt(i.q)||1)}));
let ch=ls.get(CK,{}).ch||'wa';
const save=()=>ls.set(KEY,cart);

/* bildirim */
let tt;
const toast=(m,withOpen)=>{const t=$('toast');if(!t)return;$('tMsg').textContent=m;$('tOpen').hidden=!withOpen;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),withOpen?4200:2200)};

/* sepet */
const same=(i,code,note)=>i.code===code&&(i.note||'')===(note||'');
const render=()=>{
 const n=cart.reduce((s,i)=>s+i.q,0);
 document.querySelectorAll('[data-cnt]').forEach(e=>e.textContent=cart.length);
 const cb=$('cartBtn');if(cb)cb.setAttribute('aria-label',`Teklif sepeti, ${cart.length} kalem`);
 const IT=$('items');if(!IT){save();return}
 IT.innerHTML=cart.length?cart.map((i,k)=>`<div class="it"><img src="${esc(i.img)}" alt="" width="56" height="56"><div><b>${esc(i.name)}</b><small>${esc(i.code)}</small>${i.note?`<small>${esc(i.note)}</small>`:''}</div><div class="qty"><button type="button" data-d="${k}" aria-label="${esc(i.code)} adedini azalt">−</button><input type="number" inputmode="numeric" min="1" value="${i.q}" data-k="${k}" aria-label="${esc(i.code)} adet"><button type="button" data-i="${k}" aria-label="${esc(i.code)} adedini artır">+</button></div><button class="rm" type="button" data-r="${k}">Kaldır</button></div>`).join('')+`<p class="tot">${cart.length} kalem, toplam ${n} adet</p>`
  :`<p class="de">Sepetiniz boş. Ürünlerdeki <b>Teklife ekle</b> düğmesiyle ekleyin.</p><p style="text-align:center"><a class="lnk" href="/katalog/">Kataloğa git →</a></p>`;
 if($('dRest'))$('dRest').hidden=!cart.length;
 document.querySelectorAll('.add').forEach(b=>{if(b.dataset.qty)return;const on=cart.some(i=>same(i,b.dataset.code,''));b.classList.toggle('in',on);b.textContent=on?'Sepette ✓':'Teklife ekle'});
 save();
};
const add=(code,name,img,q=1,quiet,note='')=>{q=Math.max(1,parseInt(q)||1);const f=cart.find(i=>same(i,code,note));if(f)f.q+=q;else cart.push(note?{code,name,img,q,note}:{code,name,img,q});render();
 const cb=$('cartBtn');if(cb){cb.classList.remove('bump');void cb.offsetWidth;cb.classList.add('bump')}
 if(!quiet)toast(`Teklife eklendi: ${code} · ${q} adet`,true)};
let lastFocus;
const open=()=>{lastFocus=document.activeElement;document.body.classList.add('open');$('drawer').setAttribute('aria-hidden','false');$('dClose').focus()};
const close=()=>{document.body.classList.remove('open');$('drawer').setAttribute('aria-hidden','true');if(lastFocus&&lastFocus.focus)lastFocus.focus()};
$('cartBtn').addEventListener('click',open);$('dClose').addEventListener('click',close);$('scrim').addEventListener('click',close);$('tOpen').addEventListener('click',()=>{$('toast').classList.remove('on');open()});
document.addEventListener('click',e=>{const o=e.target.closest('[data-open]');if(o){e.preventDefault();open()}});
addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('open'))close()});
if(location.hash==='#teklif-sepeti')open();

/* Teklife ekle düğmeleri (adet alanı ve not desteğiyle) */
document.addEventListener('click',e=>{const b=e.target.closest('.add');if(!b)return;
 const note=b.dataset.note||'';
 if(!b.dataset.qty&&cart.some(i=>same(i,b.dataset.code,note))){open();return}
 const q=b.dataset.qty?Math.max(1,parseInt($(b.dataset.qty).value)||1):1;
 add(b.dataset.code,b.dataset.name,b.dataset.img,q,false,note)});
$('items').addEventListener('click',e=>{const d=e.target.dataset;if(d.r!==undefined)cart.splice(+d.r,1);else if(d.i!==undefined)cart[+d.i].q++;else if(d.d!==undefined)cart[+d.d].q=Math.max(1,cart[+d.d].q-1);else return;render()});
$('items').addEventListener('change',e=>{const k=e.target.dataset.k;if(k===undefined)return;cart[+k].q=Math.max(1,parseInt(e.target.value)||1);render()});

/* iletişim ve gönderim yolu */
const F=['fa','ff','ft','fn'];
const saved=ls.get(CK,{});F.forEach(k=>{if(saved[k])$(k).value=saved[k]});
const keep=()=>{const o={ch};F.forEach(k=>o[k]=$(k).value);ls.set(CK,o)};
F.forEach(k=>$(k).addEventListener('input',()=>{keep();if(k==='fa')$('fa').removeAttribute('aria-invalid')}));
const CH={wa:['WhatsApp taslağını aç','Mesaj taslağı WhatsApp\'ta açılır. Göndermek için WhatsApp\'ta Gönder\'e basmanız gerekir.'],
 mail:['E-posta taslağını aç','E-posta uygulamanızda '+MAIL+' adresine bir taslak açılır. Göndermek için e-posta uygulamanızda Gönder\'e basmanız gerekir.']};
const setCh=c=>{ch=c;document.querySelectorAll('[data-ch]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.ch===c));$('wPhone').hidden=c!=='mail';$('send').textContent=CH[c][0];$('chNote').textContent=CH[c][1];$('dNote').textContent='';$('dNote').className='note';keep()};
document.querySelectorAll('[data-ch]').forEach(b=>b.addEventListener('click',()=>setCh(b.dataset.ch)));
setCh(ch==='mail'?'mail':'wa');
const v=id=>$(id).value.trim();
const listText=()=>cart.map((i,k)=>`${k+1}) ${i.code} – ${i.name}\n   Adet: ${i.q}${i.note?'\n   Kişiselleştirme: '+i.note:''}`).join('\n');
const msg=()=>{const L=['Merhaba, aşağıdaki ürünler için fiyat teklifi rica ediyorum.','',listText(),'','Ad soyad: '+v('fa')];if(v('ff'))L.push('Firma: '+v('ff'));if(ch==='mail'&&v('ft'))L.push('Telefon: '+v('ft'));if(v('fn'))L.push('Not: '+v('fn'));return L.join('\n')};
const note=(t,c)=>{const n=$('dNote');n.textContent=t;n.className='note'+(c?' '+c:'')};
const valid=()=>{if(!cart.length){note('Önce sepete ürün ekleyin.','err');return false}if(!v('fa')){$('fa').setAttribute('aria-invalid','true');$('fa').focus();note('Lütfen ad soyad girin.','err');return false}return true};
$('send').addEventListener('click',e=>{if(!valid()){e.preventDefault();return}
 const a=e.currentTarget;
 conv('8KZFCOWhpsIdEKS-47ZE');
 if(ch==='wa'){a.href='https://wa.me/'+PHONE+'?text='+encodeURIComponent(msg());a.target='_blank';a.rel='noopener';note('WhatsApp taslağı açıldı. Talebiniz, WhatsApp\'ta Gönder\'e bastığınızda iletilir.','ok')}
 else{a.removeAttribute('target');a.href='mailto:'+MAIL+'?subject='+encodeURIComponent('Teklif talebi – '+v('fa')+(v('ff')?' / '+v('ff'):''))+'&body='+encodeURIComponent(msg());note('E-posta taslağı açıldı. Talebiniz, e-posta uygulamanızda Gönder\'e bastığınızda iletilir. Açılmadıysa listeyi kopyalayıp '+MAIL+' adresine gönderin.','ok')}});
$('copyList').addEventListener('click',async()=>{if(!cart.length){note('Sepet boş.','err');return}try{await navigator.clipboard.writeText(msg());note('Liste panoya kopyalandı.','ok')}catch(e){note('Kopyalanamadı; listeyi elle seçip kopyalayın.','err')}});

/* renk ailesi kartları: renk değişince fotoğraf, kod, bağlantı ve sepet varyantı birlikte değişir */
const famSet=(card,i)=>{const V=JSON.parse(card.dataset.v),x=V[i];if(!x)return;card.dataset.sel=i;
 const im=card.querySelector('.pi img');im.src=x.i;im.alt=x.c+' '+x.n;
 card.querySelectorAll('.pi,h3 a').forEach(a=>a.href=x.u);card.querySelector('h3 a').textContent=x.n;card.querySelector('.code').textContent=x.c;
 const b=card.querySelector('.add');b.dataset.code=x.c;b.dataset.name=x.n;b.dataset.img=x.i;
 const p=card.querySelector('[data-pers]');if(p)p.href='/ucretsiz-araclar/?k='+encodeURIComponent(x.c)+'#kilit-tasarla';
 card.querySelectorAll('.sws button').forEach((s,k)=>{s.classList.toggle('on',k===i);s.setAttribute('aria-pressed',k===i)});
 card.querySelector('.swl b').textContent=x.col;render()};
document.addEventListener('click',e=>{const s=e.target.closest('.fam .sws button');if(!s)return;famSet(s.closest('.fam'),+s.dataset.i)});
window.kose={add,open,toast,famSet,render};
/* başka sitelere gömülü araçlardan gelen liste: ?sepet= */
(function(){const qs=new URLSearchParams(location.search),raw=qs.get('sepet');if(!raw)return;
 let n=0;try{const j=JSON.parse(decodeURIComponent(escape(atob(raw.replace(/-/g,'+').replace(/_/g,'/')))));
  if(Array.isArray(j))j.slice(0,30).forEach(r=>{if(!Array.isArray(r))return;const[c,nm,im,q]=r;
   if(typeof c!=='string'||!/^BD-[\w\/ .-]{1,40}$/.test(c)||typeof nm!=='string'||nm.length>200||typeof im!=='string'||!/^\/urunler\/[\w.-]+\.webp$/.test(im))return;
   add(c,nm,im,Math.min(999,Math.max(1,parseInt(q)||1)),true);n++})}catch(e){}
 qs.delete('sepet');qs.delete('kaynak');history.replaceState(null,'',location.pathname+(qs.toString()?'?'+qs:'')+location.hash);
 if(n){toast(`Araçtan gelen ${n} kalem teklif sepetine eklendi`,true);open()}})();

/* menü */
const mb=$('mnavBtn'),mn=$('mainnav');
mb.addEventListener('click',e=>{e.stopPropagation();const o=!mn.classList.contains('open');mn.classList.toggle('open',o);mb.setAttribute('aria-expanded',o)});
document.addEventListener('click',e=>{if(!e.target.closest('#mainnav,#mnavBtn')){mn.classList.remove('open');mb.setAttribute('aria-expanded',false)}});
document.querySelectorAll('.ddb').forEach(x=>x.addEventListener('click',e=>{e.stopPropagation();const d=x.parentElement,o=!d.classList.contains('open');document.querySelectorAll('.dd.open').forEach(z=>{if(z!==d){z.classList.remove('open');z.querySelector('.ddb').setAttribute('aria-expanded',false)}});d.classList.toggle('open',o);x.setAttribute('aria-expanded',o)}));
document.addEventListener('click',e=>{if(!e.target.closest('.dd'))document.querySelectorAll('.dd.open').forEach(d=>{d.classList.remove('open');d.querySelector('.ddb').setAttribute('aria-expanded',false)})});
addEventListener('keydown',e=>{if(e.key==='Escape')document.querySelectorAll('.dd.open').forEach(d=>{d.classList.remove('open');d.querySelector('.ddb').setAttribute('aria-expanded',false)})});
render();
}

/* Google Ads dönüşümleri + çerez onayı (Consent Mode v2) */
function conv(l){try{if(window.gtag)gtag('event','conversion',{send_to:'AW-18368487204/'+l})}catch(e){}}
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href]');if(!a||a.id==='send')return;const h=a.getAttribute('href')||'';if(/^(tel:|mailto:)|wa\.me\//.test(h))conv('vGTxCOihpsIdEKS-47ZE')},true);
(function(){const K='koseCerez';let c=null;try{c=localStorage.getItem(K)}catch(e){}
 const set=v=>{try{localStorage.setItem(K,v)}catch(e){}const g=v==='1'?'granted':'denied';if(window.gtag){gtag('consent','update',{ad_storage:g,ad_user_data:g,ad_personalization:g,analytics_storage:g});gtag('set','ads_data_redaction',v!=='1')}};
 const show=()=>{if(document.getElementById('cerez'))return;const d=document.createElement('div');d.id='cerez';d.setAttribute('role','dialog');d.setAttribute('aria-label','Çerez tercihi');
  d.innerHTML='<p>Reklamlarımızın sonucunu ölçmek için onayınızla Google Ads çerezleri kullanıyoruz. Sepet bilgileriniz Google\'a gönderilmez. <a href="/cerez-politikasi/">Ayrıntılar</a></p><div><button type="button" class="btn ln" data-v="0">Reddet</button><button type="button" class="btn red" data-v="1">Kabul et</button></div>';
  d.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;set(b.dataset.v);d.remove()});document.body.appendChild(d)};
 if(c!=='1'&&c!=='0')show();
 document.addEventListener('click',e=>{if(e.target.closest&&e.target.closest('[data-cerez]')){e.preventDefault();show()}});
})();
