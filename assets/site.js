{
const $=id=>document.getElementById(id);
const PHONE='905422371283',MAIL='info@koseisguvenligi.com',KEY='koseSepet';
let cart=[];try{cart=JSON.parse(localStorage.getItem(KEY)||'[]')}catch(e){cart=[]}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(cart))}catch(e){}};
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const R=document.body.dataset.root||'';
let tt;const toast=m=>{const t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),1800)};
const listText=()=>cart.map(i=>`• ${i.code} ${i.name}${i.note?' ('+i.note+')':''}: ${i.q} adet`).join('\n');
const msg=()=>{const v=id=>$(id).value.trim();return `Merhaba, aşağıdaki ürünler için fiyat teklifi rica ediyorum.\n\n${listText()}\n\nAd soyad: ${v('fa')}\nFirma: ${v('ff')}\nTelefon: ${v('ft')}\nE-posta: ${v('fe')}${v('fn')?'\nNot: '+v('fn'):''}`};
const img=s=>/^(https?:|\/)/.test(s)?s:R+s.replace(/^(\.\.\/)+/,'');
const render=()=>{const n=cart.reduce((s,i)=>s+i.q,0);$('cartCnt').textContent=cart.length;if($('mCnt'))$('mCnt').textContent=cart.length;
 $('items').innerHTML=cart.length?cart.map((i,k)=>`<div class="it"><img src="${esc(img(i.img))}" alt=""><div><b>${esc(i.name)}</b><small>${esc(i.code)}${i.note?' · '+esc(i.note):''}</small></div><div class="qty"><button type="button" data-d="${k}" aria-label="Azalt">−</button><input type="number" min="1" value="${i.q}" data-k="${k}" aria-label="${esc(i.code)} adet"><button type="button" data-i="${k}" aria-label="Artır">+</button></div><button class="rm" type="button" data-r="${k}">Kaldır</button></div>`).join('')+`<p style="padding-top:12px;color:var(--mut);font-size:14px">${cart.length} kalem, toplam ${n} adet</p><a class="tip" href="${R}loto-proseduru-olustur/"><b>Bu ürünler hangi makine için?</b>Makinenizin LOTO prosedürünü ücretsiz oluşturun, eksik ürün kalmasın.</a>`:`<p class="de">Sepetiniz boş. Ürünlerdeki <b>Teklife ekle</b> düğmesiyle ekleyin.</p><a class="tip" href="${R}#urun-secici"><b>Ne alacağınızdan emin değil misiniz?</b>Ürün seçiciyle 3 soruda doğru kilitleme cihazını bulun.</a>`;
 document.querySelectorAll('.add').forEach(b=>{const on=cart.some(i=>i.code===b.dataset.code&&!i.note);b.classList.toggle('in',on);b.textContent=on?'Sepette ✓':(b.dataset.label||'Teklife ekle')});save()};
const add=(code,name,im,q=1,quiet)=>{const f=cart.find(i=>i.code===code&&!i.note);if(f)f.q+=q;else cart.push({code,name,img:im,q});render();if(!quiet)toast(`${code} teklif sepetine eklendi`)};
const open=()=>{document.body.classList.add('open');$('drawer').setAttribute('aria-hidden','false');$('dClose').focus()};
const close=()=>{document.body.classList.remove('open');$('drawer').setAttribute('aria-hidden','true')};
$('cartBtn').addEventListener('click',open);$('dClose').addEventListener('click',close);$('scrim').addEventListener('click',close);
document.querySelectorAll('[data-open]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();open()}));
addEventListener('keydown',e=>{if(e.key==='Escape')close()});
document.addEventListener('click',e=>{const b=e.target.closest('.add');if(!b)return;const f=cart.find(i=>i.code===b.dataset.code&&!i.note);if(f&&!b.dataset.qty){open();return}const q=b.dataset.qty?Math.max(1,parseInt($(b.dataset.qty).value)||1):1;add(b.dataset.code,b.dataset.name,b.dataset.img,q)});
$('items').addEventListener('click',e=>{const d=e.target.dataset;if(d.r!==undefined)cart.splice(+d.r,1);else if(d.i!==undefined)cart[+d.i].q++;else if(d.d!==undefined)cart[+d.d].q=Math.max(1,cart[+d.d].q-1);else{if(e.target.closest('.tip'))close();return}render()});
$('items').addEventListener('change',e=>{const k=e.target.dataset.k;if(k===undefined)return;cart[+k].q=Math.max(1,parseInt(e.target.value)||1);render()});
const valid=()=>{if(!cart.length){$('dNote').textContent='Önce sepete ürün ekleyin.';return false}if(!$('fa').value.trim()||!$('ft').value.trim()){$('dNote').textContent='Lütfen ad soyad ve telefon girin.';$('fa').focus();return false}return true};
$('sendWa').addEventListener('click',e=>{if(!valid()){e.preventDefault();return}e.currentTarget.href='https://wa.me/'+PHONE+'?text='+encodeURIComponent(msg());e.currentTarget.target='_blank'});
$('sendMail').addEventListener('click',e=>{if(!valid()){e.preventDefault();return}e.currentTarget.href='mailto:'+MAIL+'?subject='+encodeURIComponent('Teklif talebi - '+$('fa').value.trim())+'&body='+encodeURIComponent(msg())});
$('copyList').addEventListener('click',async()=>{if(!cart.length){$('dNote').textContent='Sepet boş.';return}try{await navigator.clipboard.writeText(msg());$('dNote').textContent='Liste kopyalandı.'}catch(e){$('dNote').textContent='Kopyalanamadı; listeyi elle seçip kopyalayın.'}});
const tb=$('tbtn'),tl=$('tlist');if(tb){const ts=o=>{tl.hidden=!o;tb.setAttribute('aria-expanded',o)};tb.addEventListener('click',e=>{e.stopPropagation();ts(tl.hidden)});document.addEventListener('click',e=>{if(!e.target.closest('#tmenu'))ts(false)})}
const mb=$('mnavBtn'),mn=$('mainnav');if(mb){mb.addEventListener('click',e=>{e.stopPropagation();const o=!mn.classList.contains('open');mn.classList.toggle('open',o);mb.setAttribute('aria-expanded',o)});document.addEventListener('click',e=>{if(!e.target.closest('#mainnav,#mnavBtn'))mn.classList.remove('open')})}
document.querySelectorAll('.ddb').forEach(x=>x.addEventListener('click',e=>{e.stopPropagation();const d=x.parentElement,o=!d.classList.contains('open');d.classList.toggle('open',o);x.setAttribute('aria-expanded',o)}));document.addEventListener('click',e=>{if(!e.target.closest('.dd'))document.querySelectorAll('.dd.open').forEach(d=>d.classList.remove('open'))});
window.kose={add,open,toast};
render();
}