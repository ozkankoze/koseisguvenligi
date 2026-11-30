/* Köse İş Güvenliği – başka sitelere gömülen araçlar için hafif sepet ve yükseklik bildirimi */
{
const SITE='https://www.koseisguvenligi.com';
let list=[];
const tb=document.getElementById('etoast');
const url=()=>{const s=JSON.stringify(list.map(i=>[i.code,i.name,i.img,i.q]));const b=btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');return SITE+'/katalog/?sepet='+b+'&kaynak=gomulu'};
const go=()=>{if(!list.length)return;window.open(url(),'_blank','noopener');list=[];hide()};
let t;
const hide=()=>{if(tb)tb.classList.remove('on')};
const toast=(m,withOpen)=>{if(!tb)return;tb.querySelector('span').textContent=m;tb.querySelector('button').hidden=!(withOpen&&list.length);tb.classList.add('on');clearTimeout(t);t=setTimeout(hide,withOpen?9000:3500)};
const add=(code,name,img,q=1,quiet)=>{q=Math.max(1,parseInt(q)||1);const f=list.find(i=>i.code===code);if(f)f.q+=q;else list.push({code,name,img,q});if(!quiet)toast(`Listeye eklendi: ${code} · ${q} adet`,true)};
if(tb)tb.querySelector('button').addEventListener('click',go);
window.kose={add,open:go,toast:(m)=>toast(m,true),famSet(){},render(){}};
/* gömen sayfaya yükseklik bildir */
const post=()=>{try{parent.postMessage({koseH:Math.ceil(document.documentElement.scrollHeight)},'*')}catch(e){}};
if(window.ResizeObserver)new ResizeObserver(post).observe(document.body);
addEventListener('load',post);post();
}
