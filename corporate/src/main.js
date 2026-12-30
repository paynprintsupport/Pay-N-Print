import './style.css';
import {prepareFiles} from '../station/ui/formats.mjs';
import {createIcons,CirclePlay, Bookmark, BookmarkPlus, Printer, Tag, Languages, Calculator, ArrowDown, SlidersHorizontal, RotateCcw, FileUp, ChevronRight, LockKeyhole, ScanLine, Wallet, Store, X} from 'lucide';
import {lineQuote,RATES,COLOR_RATES} from './pricing.mjs';
import {words} from './text.js';
createIcons({icons:{CirclePlay,Bookmark,BookmarkPlus,Printer,Tag,Languages,Calculator,ArrowDown,SlidersHorizontal,RotateCcw,FileUp,ChevronRight,LockKeyhole,ScanLine,Wallet,Store,X}});
const el=id=>document.getElementById(id);
const all=s=>document.querySelectorAll(s);
const put=(id,value)=>{el(id).textContent=value};
const pick=name=>document.querySelector('input[name='+name+']:checked').value;
function read(key,backup){try{return JSON.parse(localStorage.getItem('pnp.'+key))??backup}catch{return backup}}
function write(key,value){try{localStorage.setItem('pnp.'+key,JSON.stringify(value));return true}catch{return false}}
let en=(new URLSearchParams(location.search).get('lang')||read('language','te'))==='en',pdf=null,token=0,reading=false,q=null,warn='',timer;
let saved=read('estimates',[]);
if(!Array.isArray(saved))saved=[];
saved=saved.filter(item=>{try{lineQuote(item.pages,item.copies,item.paper,item.sides);return Number.isFinite(item.date)}catch{return false}}).slice(0,20);
const t=k=>words[k]?.[en?1:0]||k;
const money=a=>'₹'+(a/100).toLocaleString('en-IN');
function toast(s){clearTimeout(timer);put('toast',s);el('toast').hidden=false;timer=setTimeout(()=>el('toast').hidden=true,3600)}
function add(parent,tag,text,click){const n=document.createElement(tag);n.textContent=text;if(click)n.onclick=click;parent.append(n);return n}
function modal(title){put('title',title);el('content').replaceChildren();if(!el('dialog').open)el('dialog').showModal();return el('content')}
el('close').onclick=()=>el('dialog').close();
function applyLanguage(){
 document.documentElement.lang=en?'en':'te';document.title='PayNPrint ATM | '+t('corporateTag');
 all('[data-t]').forEach(n=>n.textContent=t(n.dataset.t));
 el('atmEntry').href='/atm?lang='+(en?'en':'te');
 el('adminLink').href='/atm/admin?lang='+(en?'en':'te');
 el('shopLink').href='/atm/shop?lang='+(en?'en':'te');
 put('locale',en?'తెలుగు':'English');
 all('a[data-route]').forEach(link=>link.href=link.dataset.route+'?lang='+(en?'en':'te'));
 all('a.demoButton').forEach(link=>{if(!link.dataset.route)link.href='/demo?lang='+(en?'en':'te')});
 all('[data-step]').forEach(n=>n.setAttribute('aria-label',t(n.dataset.for)+' '+n.textContent));
 update();
}
el('lang').onclick=()=>{en=!en;write('language',en?'en':'te');applyLanguage()};

function update(){
 let pages=el('pages').valueAsNumber,copies=el('copies').valueAsNumber;
 const paper=pick('paper'),sides=pick('sides'),color=pick('ink')==='color',rates=color?COLOR_RATES:RATES;
 put('printInk',t(color?'color':'bw'));el('printInk').dataset.color=String(color);
 try{q=reading?null:{...lineQuote(pages,copies,paper,sides,rates),color}}catch{q=null}
 put('filename',reading?t('reading'):pdf?.name||t('choose'));put('hint',pdf?pages+' '+(pages===1?(en?'page':'పేజీ'):(en?'pages':t('pages')))+' · '+(pdf.size<1048576?Math.max(1,Math.ceil(pdf.size/1024))+' KB':(pdf.size/1048576).toFixed(2)+' MB'):t('hint'));
 el('remove').hidden=!(pdf||reading);document.querySelector('.privacy a').hidden=!!(pdf||reading);
 el('pages').disabled=!!(pdf||reading);
 for(const b of all('[data-step]')){
  const input=el(b.dataset.for);
  b.disabled=input.disabled||(b.dataset.step==='1'?input.valueAsNumber>=+input.max:input.valueAsNumber<=+input.min);
 }
 put('amount',q?money(q.amount):'—');put('line',q?pages+' × '+copies:'—');
 put('rate',paper+' · '+money(rates[paper]));put('printed',q?q.impressions:'—');put('sheets',q?q.sheets+' · '+t(sides):'—');
 put('warn',!q&&!reading?t('invalid'):warn?t(warn):'');
 el('print').disabled=el('save').disabled=!q;
 const canPrepare=pdf&&q&&copies<=3;
 el('prepare').hidden=!canPrepare;
 el('prepareHint').hidden=!pdf;
 put('prepareHint',t(canPrepare?'prepareHint':'prepareLimit'));
 put('count',saved.length);el('count').hidden=!saved.length;
}
all('[data-step]').forEach(n=>n.onclick=()=>{
 const i=el(n.dataset.for);if(i.disabled)return;
 i.value=Math.max(+i.min,Math.min(+i.max,Math.round(i.valueAsNumber||0)+Number(n.dataset.step)));
 warn='';update();
});
all('.inputs input').forEach(i=>i.oninput=()=>{warn='';update()});
// Only send to a same-origin tab which knows this one-use random channel.
// The fragment is stripped by the recipient and is never sent to the web server.
let stopHandoff=()=>{};
window.addEventListener('pagehide',()=>stopHandoff());
el('prepare').onclick=()=>{
 if(!pdf||!q||q.copies>3)return;
 stopHandoff();
 try {
  const name='prepare-'+crypto.randomUUID();
  const channel=new BroadcastChannel(name);
  const job={file:pdf,color:q.color,copies:q.copies,paper:q.paper,duplex:q.sides==='double'};
  const timer=setTimeout(()=>{stopHandoff();toast(t('prepareRetry'))},25000);
  stopHandoff=()=>{clearTimeout(timer);channel.close();stopHandoff=()=>{}};
  channel.onmessage=event=>{
   if(event.origin!==location.origin||event.data!=='ready')return;
   try { channel.postMessage(job); } catch { toast(t('prepareRetry')); }
   stopHandoff();
  };
  window.open('/demo?lang='+(en?'en':'te')+'#'+name,'_blank','noopener');
  toast(t('prepareWait'));
 }catch{stopHandoff();toast(t('prepareRetry'))}
};
function detach(){stopHandoff();token++;pdf=null;reading=false;el('file').value='';warn=''}
function restore(item){
 detach();el('pages').value=item.pages;el('copies').value=item.copies;
 for(const radio of all('[name=ink]'))radio.checked=radio.value===(item.color?'color':'bw');
 for(const name of ['paper','sides'])for(const radio of all('[name='+name+']'))radio.checked=radio.value===item[name];
 el('dialog').close();update();
}
el('remove').onclick=()=>{detach();el('pages').value=1;update()};
el('reset').onclick=()=>restore({pages:1,copies:1,paper:'A4',sides:'single'});
async function choose(files){
 if(!files.length)return;
 const batch=Array.from(files);
 detach();const current=token;reading=true;el('pages').value=1;update();
 try{
  const f=await prepareFiles(batch,name=>'/demo/'+name,()=>import('pdf-lib'));
  const data=await f.arrayBuffer();
  if(new TextDecoder().decode(data.slice(0,5))!=='%PDF-')throw Error();
  const {PDFDocument}=await import('pdf-lib');
  const count=(await PDFDocument.load(data,{updateMetadata:false,throwOnInvalidObject:true})).getPageCount();
  if(current!==token)return;
  if(count<1||count>1000)throw Error('range');
  pdf=f;el('pages').value=count;
 }catch(e){if(current===token)warn=e.message==='range'?'invalid':e.message==='officeFailed'?'officeFailed':'badPdf'}
 finally{if(current===token){reading=false;update()}}
}
el('drop').onclick=()=>el('file').click();
el('file').onchange=e=>choose(e.target.files);
el('drop').ondragover=e=>{e.preventDefault();el('drop').classList.add('over')};
el('drop').ondragleave=()=>el('drop').classList.remove('over');
el('drop').ondrop=e=>{e.preventDefault();el('drop').classList.remove('over');choose(e.dataTransfer.files)};
for(const action of ['dragover','drop'])window.addEventListener(action,e=>e.preventDefault());
el('print').onclick=()=>{if(q)window.print()};
function remember(items){if(!write('estimates',items)){toast(t('failed'));return false}saved=items;update();return true}
el('save').onclick=()=>{if(q&&remember([{...q,date:Date.now()},...saved].slice(0,20)))toast(t('done'))};
el('saved').onclick=()=>{
 const box=modal(t('saved'));
 if(!saved.length)add(box,'p',t('empty'));
 saved.forEach((entry,i)=>{
  const r=add(box,'article','');
  const {pages,copies,paper,sides,date}=entry;
  const quote=lineQuote(pages,copies,paper,sides,entry.color?COLOR_RATES:RATES);
  add(r,'strong',money(quote.amount)+' · '+t(entry.color?'color':'bw')+' · '+paper+' · '+pages+' × '+copies+' · '+t(sides));
  add(r,'p',new Date(date).toLocaleString(en?'en-IN':'te-IN'));
  add(r,'button',t('again'),()=>{restore(entry);el('calculator').scrollIntoView()});
  add(r,'button',t('remove'),()=>{if(remember(saved.filter((_,n)=>n!==i)))el('saved').click()});
 });
};
el('rates').onclick=()=>{
 const box=modal(t('rates'));
 for(const [size,rate] of Object.entries(RATES))add(box,'article',size+' · '+t('bw')+' '+money(rate)+' · '+t('color')+' '+money(COLOR_RATES[size])+' / '+t('rate'));
 add(box,'p',t('why'));
};
applyLanguage();

fetch('/api/health',{cache:'no-store'}).then(r=>r.json()).then(h=>{if(h.paymentMode==='live'&&h.paymentConfigured)document.querySelector('.heroNotice').hidden=true}).catch(()=>{});
