{
const $=id=>document.getElementById(id);
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s).toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[̀-ͯ]/g,'');
const cmp=s=>norm(s).replace(/[^a-z0-9]/g,'');
const CATS=window.CATS||[];
const cards=[...document.querySelectorAll('#grid .pc')];
cards.forEach(c=>{c._k=cmp(c.dataset.k);if(c.dataset.v)c._v=JSON.parse(c.dataset.v).map(x=>cmp(x.c+' '+x.n))});
const mob=matchMedia('(max-width:700px)').matches,STEP=mob?12:24;
const sp=new URLSearchParams(location.search);
let cat=sp.get('k')||'all',lim=STEP;
if(cat!=='all'&&!CATS.some(c=>c.s===cat))cat='all';
$('q').value=sp.get('q')||'';
const toks=q=>norm(q).split(/\s+/).map(cmp).filter(Boolean);
const filter=(push)=>{
 const q=$('q').value.trim(),T=toks(q);let m=0,codes=0,shown=0;
 cards.forEach(c=>{
  const ok=(cat==='all'||c.dataset.c===cat)&&T.every(t=>c._k.includes(t));
  if(ok){m++;codes+=+c.dataset.n||1;
   if(c._v&&T.length){const i=c._v.findIndex(k=>T.every(t=>k.includes(t)));if(i>-1&&+c.dataset.sel!==i)window.kose.famSet(c,i)}}
  const vis=ok&&m<=lim;c.hidden=!vis;if(vis)shown++});
 const cn=cat==='all'?'':(CATS.find(c=>c.s===cat)||{}).n;
 $('shown').textContent=m?`${codes} ürün${cn?' · '+cn:''}`:'';
 const em=$('empty');em.hidden=!!m;
 if(!m){const wa='https://wa.me/905422371283?text='+encodeURIComponent(`Merhaba, sitede "${q}" için ürün bulamadım. Yardımcı olabilir misiniz?`);
  em.innerHTML=`<b>“${esc(q)}” için ${cn?esc(cn)+' kategorisinde ':''}sonuç bulunamadı.</b><span>Ürün kodunun bir kısmını (ör. G01, D05, F22) veya ürün adını deneyin.</span><div class="cta">${cn?`<button class="btn ln sm" type="button" data-all>Tüm kategorilerde ara</button><a class="btn ln sm" href="/${esc(cat)}/">${esc(cn)} sayfasına dön</a>`:`<button class="btn ln sm" type="button" data-clear>Aramayı temizle</button>`}<a class="btn wa2 sm" href="${wa}">WhatsApp'tan sorun</a></div>`}
 const more=$('moreBtn');more.parentElement.hidden=!(m>lim);more.textContent=`Daha fazla göster (${m-lim} sonuç daha)`;
 document.querySelectorAll('#chips .chip').forEach(b=>{b.classList.toggle('on',b.dataset.f===cat);b.setAttribute('aria-pressed',b.dataset.f===cat)});
 const u=new URL(location.href);q?u.searchParams.set('q',q):u.searchParams.delete('q');cat!=='all'?u.searchParams.set('k',cat):u.searchParams.delete('k');
 if(u.href!==location.href)history.replaceState(null,'',u);
};
const setCat=c=>{cat=c;lim=STEP;filter()};
$('chips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(b)setCat(b.dataset.f)});
let it;$('q').addEventListener('input',()=>{lim=STEP;clearTimeout(it);it=setTimeout(filter,120)});
$('cform').addEventListener('submit',e=>{e.preventDefault();filter();$('q').blur()});
$('empty').addEventListener('click',e=>{if(e.target.closest('[data-all]'))setCat('all');else if(e.target.closest('[data-clear]')){$('q').value='';filter();$('q').focus()}});
$('moreBtn').addEventListener('click',()=>{lim+=STEP;filter()});
filter();
const pk=$('urun-secici');if(pk&&(location.hash==='#urun-secici'||sp.get('uygun')))pk.open=true;
addEventListener('hashchange',()=>{if(location.hash==='#urun-secici'&&pk)pk.open=true});
}
