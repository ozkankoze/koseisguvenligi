/* Video Merkezi oynatıcısı ve filtresi. Üçüncü taraf istek veya izleme yok; YouTube yalnızca kullanıcı oynatınca yüklenir. */
(()=>{
const bas=Math.max(0,parseFloat(new URLSearchParams(location.search).get('t'))||0);
document.querySelectorAll('[data-vp]').forEach(k=>{
 const v=k.querySelector('video'),b=k.querySelector('.vp-play'),h=k.querySelector('.vp-err');
 if(b)b.hidden=false;
 if(!v){if(b)b.addEventListener('click',()=>{const f=document.createElement('iframe');f.src='https://www.youtube-nocookie.com/embed/'+encodeURIComponent(k.dataset.yt)+'?autoplay=1&rel=0';f.title=k.dataset.ad;f.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';f.allowFullscreen=true;f.referrerPolicy='strict-origin-when-cross-origin';k.replaceChildren(f);f.focus()});return}
 if(v.dataset.poster){const y=()=>{v.poster=v.dataset.poster};
  if('IntersectionObserver'in window){const o=new IntersectionObserver(e=>{if(e.some(x=>x.isIntersecting)){y();o.disconnect()}},{rootMargin:'300px'});o.observe(k)}else y()}
 let ilk=bas;v.controls=false; /* kapak okunaklı kalsın; oynatınca yerleşik kontroller gelir */
 const hata=()=>{if(h&&h.hidden){v.pause();h.hidden=false;b.hidden=true;v.controls=false}};
 const git=t=>{const s=()=>{v.currentTime=Math.min(t,Math.max(0,(v.duration||t)-.1))};v.readyState>0?s():v.addEventListener('loadedmetadata',s,{once:true})};
 const oynat=t=>{v.controls=true;if(t!=null)git(t);const p=v.play();if(p)p.catch(e=>{if(e&&e.name==='NotSupportedError')hata()})};
 b.addEventListener('click',()=>{oynat(ilk||null);v.focus()});
 v.addEventListener('play',()=>{b.hidden=true;v.controls=true;ilk=0});
 v.addEventListener('error',hata);
 const s=v.querySelectorAll('source');if(s.length)s[s.length-1].addEventListener('error',hata);
 if(h)h.querySelector('[data-tekrar]').addEventListener('click',()=>{h.hidden=true;v.controls=true;v.load();oynat();v.focus()});
 document.querySelectorAll('button[data-t]').forEach(x=>x.addEventListener('click',()=>{oynat(+x.dataset.t);k.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});v.focus({preventScroll:true})}));
});

/* arama ve kategori filtresi (katalogdaki davranışla aynı) */
const g=document.getElementById('vgrid');if(!g)return;
const $=i=>document.getElementById(i),duz=s=>s.toLocaleLowerCase('tr').replace(/ı/g,'i').normalize('NFD').replace(/[\u0300-\u036f]/g,''),sik=s=>duz(s).replace(/[^a-z0-9]/g,'');
const K=[...g.querySelectorAll('.vc')].map(e=>({e,k:sik(e.dataset.k),c:e.dataset.c})),C=[...document.querySelectorAll('#vchips .chip')],ADIM=24;
const sp=new URLSearchParams(location.search);let kat=sp.get('k')||'all',lim=ADIM;if(!C.some(c=>c.dataset.f===kat))kat='all';
$('vq').value=sp.get('q')||'';
const suz=()=>{const q=$('vq').value.trim(),T=duz(q).split(/\s+/).map(sik).filter(Boolean);let m=0;
 K.forEach(x=>{const ok=(kat==='all'||x.c===kat)&&T.every(t=>x.k.includes(t));if(ok)m++;x.e.hidden=!(ok&&m<=lim)});
 $('vsay').textContent=m+' video';$('vbos').hidden=!!m;$('vdaha').parentElement.hidden=m<=lim;
 C.forEach(c=>{const o=c.dataset.f===kat;c.classList.toggle('on',o);c.setAttribute('aria-pressed',o)});
 const u=new URL(location.href);q?u.searchParams.set('q',q):u.searchParams.delete('q');kat!=='all'?u.searchParams.set('k',kat):u.searchParams.delete('k');if(u.href!==location.href)history.replaceState(null,'',u)};
let z;$('vq').addEventListener('input',()=>{lim=ADIM;clearTimeout(z);z=setTimeout(suz,120)});
$('vform').addEventListener('submit',e=>{e.preventDefault();suz()});
$('vchips').addEventListener('click',e=>{const c=e.target.closest('.chip');if(c){kat=c.dataset.f;lim=ADIM;suz()}});
$('vtemizle').addEventListener('click',()=>{kat='all';$('vq').value='';suz();$('vq').focus()});
$('vdaha').addEventListener('click',()=>{lim+=ADIM;suz()});
suz();
})();
