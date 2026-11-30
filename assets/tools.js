{
const $=id=>document.getElementById(id);
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PM=window.PM||{};
const P=c=>PM[c]?{code:c,name:PM[c].n,img:PM[c].i,url:PM[c].u}:null;
const K=()=>window.kose;
const add=(...a)=>K().add(...a),open=()=>K().open(),toast=(m,o)=>K().toast(m,o);
const CHECK='Ön seçimdir. Kesin model; şalter veya vananın marka/modeli ve ölçüsü doğrulandıktan sonra belirlenir.';

/* ürün seçici */
const W={
 el:['Elektrik panosu / şalter',[
  ['Minyatür sigorta (otomat)','BD-D05-1-RED',['BD-D14','BD-D2394','BD-D05-5-RED'],'Sigortanın kolunu kapalı konumda tutmak için kullanılır. Kol genişliği ve kutup sayısına göre model seçilir.'],
  ['Kompakt / büyük şalter','BD-D15/D15W',['BD-D16/D16L','BD-D12X','BD-D13X'],'Kompakt şalterin kolunu kavrayarak kapalı konumda tutar. Kol ölçüsüne göre model seçilir.'],
  ['Termik / motor koruma şalteri','BD-K34',['BD-K46-1'],'Termik şalterin koluna takılan kilitleme ürünüdür.'],
  ['Kartuş / bıçaklı sigorta','BD-D11N',[],'Sigorta yuvasını kelepçeyle kapatmak için kullanılır.']]],
 fi:['Elektrik fişi',[
  ['Standart fiş','BD-D41',['BD-D71'],'Fişi kilitlenebilir bir kapağın içine alır. Fiş ölçüsüne göre seçilir.'],
  ['Kanal / sanayi fişi','BD-D45',['BD-D71'],'Daha büyük sanayi fişleri için kullanılır. Fiş ölçüsüne göre seçilir.']]],
 va:['Vana / boru hattı',[
  ['Küresel vana (kollu)','BD-F01',['BD-F01D','BD-F02','BD-F07','BD-F08'],'Vana kolunu kapalı konumda tutar. Boru çapı ve kol ölçüsüne göre model seçilir.'],
  ['Kelebek vana','BD-F22',['BD-F20','BD-BVL51','BD-F37-1/F37-2'],'Kelebek vana kolunu kapalı konumda sabitler. Kol ölçüsüne göre model seçilir.'],
  ['Volanlı / sürgülü vana','BD-F11 serisi',['BD-F16'],'Volanı saran kapakla vananın çevrilmesini engeller. Volan çapına göre ölçü seçilir.'],
  ['Tapa vana','BD-F41/44',[],'Tapa vanalar için kullanılan kilitleme ürünüdür.'],
  ['Kör flanş','BD-FL01/FL02/FL03',[],'Flanş cıvatalarını kapatarak açılmasını engeller. Flanş ölçüsüne göre seçilir.'],
  ['Farklı / ulaşması zor vana','BD-F32/F32X',['BD-F33/F33X','BD-F35/F35X','BD-F31/F31S'],'Kablolu ve kollu evrensel sistemdir; vananın tipine ve erişimine göre uygunluğu kontrol edilir.']]],
 ha:['Basınçlı hava',[
  ['Hızlı bağlantı / hava hattı','BD-D31',[],'Pnömatik bağlantıyı ve fişleri kilitlemek için kullanılır. Bağlantı tipine göre kontrol edilir.']]],
 ka:['Birden çok noktayı tek kilitle',[
  ['Çelik kablolu kilitleme','BD-L01',['BD-L02','BD-L61','BD-L41'],'Çelik kabloyu birden çok noktadan geçirip tek kilitle bağlar. Kablo uzunluğu noktalar arasındaki mesafeye göre seçilir.']]]};
if($('wres')){
 let w1='el',w2=0,w3=4,wSel=[];
 const fit=new URLSearchParams(location.search).get('uygun');
 if(fit)for(const[k,v]of Object.entries(W)){const i=v[1].findIndex(o=>o[1]===fit||o[2].includes(fit));if(i>-1){w1=k;w2=i;break}}
 const wRender=()=>{
  $('wq1').innerHTML=Object.entries(W).map(([k,v])=>`<button type="button" class="opt${k===w1?' on':''}" aria-pressed="${k===w1}" data-w1="${k}">${esc(v[0])}</button>`).join('');
  $('wq2').innerHTML=W[w1][1].map((o,i)=>`<button type="button" class="opt${i===w2?' on':''}" aria-pressed="${i===w2}" data-w2="${i}">${esc(o[0])}</button>`).join('');
  document.querySelectorAll('#wq3 .opt').forEach(b=>{b.classList.toggle('on',+b.dataset.v===w3);b.setAttribute('aria-pressed',+b.dataset.v===w3)});
  const o=W[w1][1][w2],m=P(o[1]),el=(w1==='el'||w1==='fi');
  const lock=P(el?'BD-G11-RED':'BD-G01-RED'),hasp=w3>1?P(el?'BD-K43/K44':'BD-K01'):null,box=w3>6?P('BD-X04'):null;
  const acc=[[lock,w3,el?'Kişisel kilit; elektrik için yalıtkan plastik çene':'Kişisel kilit; çelik çene'],[hasp,1,'Birden fazla kişinin kilidini takmak için'],[box,1,'Çok kişili bakımda anahtarların kilitlendiği kutu']].filter(a=>a[0]);
  $('wres').innerHTML=m?`<div class="wmain"><img src="${esc(m.img)}" alt="" width="180" height="180" loading="lazy"><div><span class="k">Ön seçim · ${esc(m.code)}</span><h3><a href="${esc(m.url)}">${esc(m.name)}</a></h3><p>${esc(o[3])}</p></div></div><div class="wacc">${acc.map(a=>`<div><img src="${esc(a[0].img)}" alt="" width="56" height="56" loading="lazy"><span>${esc(a[0].name)}<small>${esc(a[0].code)} · ${esc(a[2])}</small></span><span class="q">${a[1]} adet</span></div>`).join('')}</div><div class="wfoot">${o[2].length?`<div class="alts" aria-label="Ölçüye göre diğer modeller"><small style="color:var(--mut);width:100%">Ölçüye göre diğer modeller</small>${o[2].map(c=>P(c)?`<a class="alt-a" href="${esc(P(c).url)}">${esc(c)}</a>`:'').join('')}</div>`:'<span></span>'}<button class="btn red" type="button" id="wadd">Seçimi teklife ekle</button><p class="note" style="width:100%">${CHECK}</p></div>`:'';
  wSel=[[m,1],...acc.map(a=>[a[0],a[1]])];
 };
 $('urun-secici').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.w1){w1=d.w1;w2=0}else if(d.w2!==undefined)w2=+d.w2;else if(d.v)w3=+d.v;
  else if(b.id==='wadd'){wSel.forEach(([m,q])=>add(m.code,m.name,m.img,q,true));toast(`Teklife eklendi: ${wSel.length} kalem`,true);return}else return;
  wRender()});
 wRender();
}

/* tesis şeması */
const SP=[
 [145,215,'Minyatür sigortalar (MCB)','Panodaki otomatik sigortalar tek tek kilitlenir. Model, sigortanın kol yapısına göre seçilir.','BD-D05-1-RED',['BD-D14','BD-D2394','BD-D05-5-RED']],
 [145,340,'Kompakt şalter (MCCB)','Ana şalter ve büyük kesiciler kol kilidiyle kapalı konumda tutulur. Kol ölçüsü doğrulanmalıdır.','BD-D15/D15W',['BD-D16/D16L','BD-D12X','BD-D13X']],
 [345,200,'LOTO istasyonu','Kilitler, etiketler ve çoklandırıcılar makinenin yanında düzenli durur; eksik olan hemen görülür.','BD-B103',['BD-B101','BD-B104']],
 [468,411,'Elektrik fişi','Fişle beslenen ekipmanda fiş, kilitlenebilir bir kapağın içine alınır.','BD-D41',['BD-D45','BD-D71']],
 [735,300,'Basınçlı hava bağlantısı','Hızlı bağlantı ucu kilitlenerek hattın yeniden takılması engellenir.','BD-D31',[]],
 [880,200,'Kelebek vana','Kelebek vana kolu kapalı konumda kilitlenir.','BD-F22',['BD-F20','BD-BVL51','BD-F37-1/F37-2']],
 [980,330,'Küresel vana','Küresel vananın kolu kapalı konumda tutulur. Boru çapı ve kol ölçüsü doğrulanmalıdır.','BD-F01',['BD-F01D','BD-F02','BD-F08']],
 [1090,400,'Volanlı sürgülü vana','Volanlı vanalar volanı saran kapakla kilitlenir. Volan çapı doğrulanmalıdır.','BD-F11 serisi',['BD-F16']]];
if($('spots')){
 let spI=0;
 const spRender=()=>{
  $('spots').innerHTML=SP.map((p,i)=>`<button type="button" class="spot${i===spI?' on':''}" style="left:${p[0]/12}%;top:${p[1]/5.2}%" data-s="${i}" aria-pressed="${i===spI}" aria-label="${i+1}. ${esc(p[2])}">${i+1}</button>`).join('');
  const p=SP[spI],m=P(p[4]);
  $('spanel').innerHTML=`<span class="k">Nokta ${spI+1} / ${SP.length}</span><h3>${esc(p[2])}</h3><p>${esc(p[3])}</p>${m?`<div class="pcard"><img src="${esc(m.img)}" alt="" width="96" height="96" loading="lazy"><div><small>${esc(m.code)}</small><b><a href="${esc(m.url)}" style="text-decoration:none">${esc(m.name)}</a></b><button class="btn red mini" type="button" data-sadd="${esc(m.code)}">Teklife ekle</button></div></div>`:''}${p[5].length?`<div><small style="color:var(--mut)">Ölçüye göre diğer modeller</small><div class="alts">${p[5].map(c=>P(c)?`<a class="alt-a" href="${esc(P(c).url)}">${esc(c)}</a>`:'').join('')}</div></div>`:''}<p class="note">${CHECK}</p>`;
 };
 $('spots').addEventListener('click',e=>{const b=e.target.closest('.spot');if(b){spI=+b.dataset.s;spRender()}});
 $('spanel').addEventListener('click',e=>{const b=e.target.closest('[data-sadd]');if(!b)return;const m=P(b.dataset.sadd);if(m)add(m.code,m.name,m.img)});
 spRender();
}

/* kilit tasarlayıcı */
if($('lockv')){
 const LK=window.LK||[];
 const COLS=[['1','Kırmızı','#d6131f'],['2','Sarı','#ffc400'],['3','Mavi','#1f5fd1'],['4','Yeşil','#1a9a4b'],['5','Siyah','#202020'],['6','Beyaz','#efe9d8'],['7','Turuncu','#ff7a12'],['8','Mor','#7b3fc4']];
 const SH=[['1','Plastik çene 38 mm'],['0','Çelik çene 38 mm'],['3','Plastik çene 76 mm'],['2','Çelik çene 76 mm']];
 let dc='1',ds='1';
 const pre=(new URLSearchParams(location.search).get('k')||'').match(/BD-G(\d)(\d)/);if(pre){ds=pre[1];dc=pre[2]}
 const dRender=()=>{
  $('dcol').innerHTML=COLS.map(c=>`<button type="button" class="${c[0]===dc?'on':''}" style="background:${c[2]}" data-dc="${c[0]}" aria-pressed="${c[0]===dc}" aria-label="${c[1]}" title="${c[1]}"></button>`).join('');
  const cc=COLS.find(c=>c[0]===dc);$('dcolm').textContent=cc[1];
  $('dshk').innerHTML=SH.map(x=>`<button type="button" class="opt${x[0]===ds?' on':''}" aria-pressed="${x[0]===ds}" data-ds="${x[0]}">${x[1]}</button>`).join('');
  const L=LK.find(l=>l.t===ds&&l.c===dc);if(!L)return;
  $('limg').src=L.img;
  const g=$('leng');
  g.style.cssText=`left:${L.e[0]}%;top:${L.e[1]}%;width:${L.e[2]}%;height:${L.e[3]}%;font-size:${L.e[3]*0.62}cqw`;
  g.className='eng'+(dc==='5'||dc==='8'||dc==='3'?' lt':'');g.textContent=$('dg').value.trim();
  const nb=$('lnum'),on=$('dnum').checked,q=Math.max(1,parseInt($('dq').value)||1),st=Math.max(0,parseInt($('dns').value)||0),pf=$('dnp').value.trim().toUpperCase(),w=String(st+q-1).length<3?3:String(st+q-1).length,f=x=>pf+String(x).padStart(w,'0');
  $('dnumf').style.display=on?'':'none';
  nb.style.cssText=`left:${L.b[0]}%;top:${L.b[1]}%;width:${L.b[2]}%;height:${L.b[3]}%;font-size:${L.b[3]*0.68}cqw;display:${on?'flex':'none'}`;
  nb.className=g.className;nb.textContent=f(st);
  $('dnr').textContent=on?(q>1?`${q} kilit: ${f(st)} – ${f(st+q-1)}`:`1 kilit: ${f(st)}`):'';
  const m=P(L.code);$('dcode').innerHTML=`${esc(L.code)} · ${SH.find(x=>x[0]===ds)[1]} · ${cc[1]}${m?` · <a class="lnk" href="${esc(m.url)}">Ürün sayfası</a>`:''}`;
 };
 $('kilit-tasarla').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.dc){dc=b.dataset.dc;dRender()}else if(b.dataset.ds){ds=b.dataset.ds;dRender()}});
 ['dg','dns','dnp','dq','dnum'].forEach(id=>$(id).addEventListener('input',dRender));
 $('dadd').addEventListener('click',()=>{const L=LK.find(l=>l.t===ds&&l.c===dc),m=P(L.code);if(!m)return;const q=Math.max(1,parseInt($('dq').value)||1),r=$('dnr').textContent;
  const note=['Lazer kazıma (üst gövde): '+($('dg').value.trim()||'-'),$('dnum').checked?'Numara (alt gövde): '+r.replace(/^.*?: /,''):'Numarasız','Anahtar tercihi: '+$('dk').value].join(' / ');
  add(m.code,m.name,m.img,q,false,note)});
 dRender();
}

/* ihtiyaç hesaplayıcı */
if($('rb')){
 let rows=[];
 const calc=()=>{const w=+$('w').value,p=+$('p').value,el=+$('e').value;$('wo').textContent=w;$('po').textContent=p;
  rows=[['BD-G11-RED',w+Math.ceil(w*.15),'Kişi başı 1 kilit + %15 yedek'],['BD-D05-1-RED',Math.ceil(p*el),'Elektrik izolasyon noktaları (model ölçüye göre)'],['BD-F01',Math.ceil(p*(1-el)),'Vana izolasyon noktaları (model ölçüye göre)'],['BD-K01',w>1?Math.ceil(p/3):0,'Çok kişili noktalar için'],['BD-LT07',w*3,'Kişi başı 3 etiket'],['BD-X04',w>=6?Math.ceil(w/12):0,'Grup kilitleme'],['BD-B103',Math.max(1,Math.ceil(w/20)),'Kilit ve etiket düzeni']].filter(r=>r[1]>0).map(r=>({...P(r[0]),q:r[1],why:r[2]})).filter(r=>r.code);
  $('rb').innerHTML=rows.map(r=>`<tr><td><img src="${esc(r.img)}" alt="" width="48" height="48" loading="lazy"></td><td><a href="${esc(r.url)}" style="text-decoration:none">${esc(r.name)}</a><small>${esc(r.code)} · ${esc(r.why)}</small></td><td class="q">${r.q} adet</td></tr>`).join('')};
 ['w','p','e'].forEach(id=>$(id).addEventListener('input',calc));calc();
 $('calcAdd').addEventListener('click',()=>{rows.forEach(r=>add(r.code,r.name,r.img,r.q,true));toast(`Teklife eklendi: ${rows.length} kalem`,true)});
}
}
