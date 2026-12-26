import './style.css';
import {createIcons,Bookmark, BookmarkPlus, Printer, Tag, Languages, Calculator, ArrowDown, SlidersHorizontal, RotateCcw, FileUp, ChevronRight, LockKeyhole, X} from 'lucide';
import {lineQuote,RATES} from './pricing.mjs';
import {words} from './text.js';
createIcons({icons:{Bookmark,BookmarkPlus,Printer,Tag,Languages,Calculator,ArrowDown,SlidersHorizontal,RotateCcw,FileUp,ChevronRight,LockKeyhole,X}});
const el=id=>document.getElementById(id);
const all=s=>document.querySelectorAll(s);
const put=(id,value)=>{el(id).textContent=value};
const pick=name=>document.querySelector('input[name='+name+']:checked').value;
function read(key,backup){try{return JSON.parse(localStorage.getItem('pnp.'+key))??backup}catch{return backup}}
function write(key,value){try{localStorage.setItem('pnp.'+key,JSON.stringify(value));return true}catch{return false}}
let en=read('language','te')==='en',pdf=null,token=0,reading=false,q=null,warn='',timer;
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
 document.documentElement.lang=en?'en':'te';document.title='PayNPrint | '+t('tool');
 all('[data-t]').forEach(n=>n.textContent=t(n.dataset.t));
 put('locale',en?'తెలుగు':'English');
 all('[data-step]').forEach(n=>n.setAttribute('aria-label',t(n.dataset.for)+' '+n.textContent));
 update();
}
el('lang').onclick=()=>{en=!en;write('language',en?'en':'te');applyLanguage()};
let refreshOnline=()=>{};
function update(){
 let pages=el('pages').valueAsNumber,copies=el('copies').valueAsNumber;
 const paper=pick('paper'),sides=pick('sides');
 try{q=reading?null:lineQuote(pages,copies,paper,sides)}catch{q=null}
 put('filename',reading?t('reading'):pdf?.name||t('choose'));put('hint',pdf?pages+' '+t('pages')+' · '+(pdf.size/1048576).toFixed(2)+' MB':t('hint'));
 el('remove').hidden=!(pdf||reading);document.querySelector('.privacy a').hidden=!!(pdf||reading);
 el('pages').disabled=!!(pdf||reading);
 for(const b of all('[data-step]')){
  const input=el(b.dataset.for);
  b.disabled=input.disabled||(b.dataset.step==='1'?input.valueAsNumber>=+input.max:input.valueAsNumber<=+input.min);
 }
 put('amount',q?money(q.amount):'—');put('line',q?pages+' × '+copies:'—');
 put('rate',paper+' · '+money(RATES[paper]));put('printed',q?q.impressions:'—');put('sheets',q?q.sheets+' · '+t(sides):'—');
 put('warn',!q&&!reading?t('invalid'):warn?t(warn):'');
 el('print').disabled=el('save').disabled=!q;
 put('count',saved.length);el('count').hidden=!saved.length;
 el('consent').hidden=!pdf||!cloud?.canUpload;el('send').disabled=!q||sending;
 refreshOnline();
}
all('[data-step]').forEach(n=>n.onclick=()=>{
 const i=el(n.dataset.for);if(i.disabled)return;
 i.value=Math.max(+i.min,Math.min(+i.max,Math.round(i.valueAsNumber||0)+Number(n.dataset.step)));
 warn='';update();
});
all('.inputs input').forEach(i=>i.oninput=()=>{warn='';update()});
function detach(){token++;pdf=null;reading=false;el('file').value='';el('share').checked=false;warn=''}
function restore(item){
 detach();el('pages').value=item.pages;el('copies').value=item.copies;
 for(const name of ['paper','sides'])for(const radio of all('[name='+name+']'))radio.checked=radio.value===item[name];
 el('dialog').close();update();
}
el('remove').onclick=()=>{detach();el('pages').value=1;update()};
el('reset').onclick=()=>restore({pages:1,copies:1,paper:'A4',sides:'single'});
async function choose(files){
 if(!files.length)return;
 const f=files[0],length=files.length;
 detach();const current=token;reading=true;el('pages').value=1;update();
 try{
  if(length!==1||!f.size||f.size>10485760||!/[.]pdf$/i.test(f.name))throw Error();
  const data=await f.arrayBuffer();
  if(new TextDecoder().decode(data.slice(0,5))!=='%PDF-')throw Error();
  const {PDFDocument}=await import('pdf-lib');
  const count=(await PDFDocument.load(data,{updateMetadata:false,throwOnInvalidObject:true})).getPageCount();
  if(current!==token)return;
  if(count<1||count>1000)throw Error('range');
  pdf=f;el('pages').value=count;
 }catch(e){if(current===token)warn=e.message==='range'?'invalid':'badPdf'}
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
  const quote=lineQuote(pages,copies,paper,sides);
  add(r,'strong',money(quote.amount)+' · '+paper+' · '+pages+' × '+copies+' · '+t(sides));
  add(r,'p',new Date(date).toLocaleString(en?'en-IN':'te-IN'));
  add(r,'button',t('again'),()=>{restore(entry);el('calculator').scrollIntoView()});
  add(r,'button',t('remove'),()=>{if(remember(saved.filter((_,n)=>n!==i)))el('saved').click()});
 });
};
el('rates').onclick=()=>{
 const box=modal(t('rates')+' · '+t('bw'));
 for(const [size,rate] of Object.entries(RATES))add(box,'article',size+' — '+money(rate)+' / '+t('rate'));
 add(box,'p',t('why'));
};
let cloud,account,staff=false,sending=false;
const env=import.meta.env;
if(import.meta.env.VITE_ENABLE_REQUESTS==='true'&&env.VITE_FIREBASE_API_KEY&&env.VITE_FIREBASE_AUTH_DOMAIN&&env.VITE_FIREBASE_APP_ID&&env.VITE_FIREBASE_PROJECT_ID){
 import('./cloud.js').then(async mod=>{
  cloud=mod;
  refreshOnline=()=>{
   put('auth',t(account?'signOut':'signIn'));el('controls').hidden=!account;
   put('account',(account?account.email+' · ':'')+t('onlineNote'));put('dataA',t('remote'));put('note',t('onlineNote'));
  };
  await cloud.observe((user,active)=>{
   if(user?.uid!==account?.uid){el('dialog').close();el('share').checked=false;el('content').replaceChildren()}
   account=user;staff=active;el('online').hidden=false;update();
  });
 }).catch(()=>toast(t('failed')));
}
async function run(task,btn){
 if(btn)btn.disabled=true;
 try{await task()}catch(e){if(el('dialog').open)el('dialog').close();toast(t(e.message==='file-uncertain'?'uncertain':'failed'))}
 finally{if(btn)btn.disabled=false}
}
el('auth').onclick=()=>run(()=>account?cloud.logout():cloud.login(),el('auth'));
el('send').onclick=async()=>{
 if(!q||!account||sending)return;
 sending=true;update();
 await run(async()=>{
  const id=await cloud.sendOrder(q,el('share').checked?pdf:null);
  el('reset').click();add(modal(t('received')),'p',id);
 });
 sending=false;update();
};
el('join').onclick=()=>{
 const box=modal(t('join'));const city=add(box,'input','');city.className='field';city.maxLength=60;city.placeholder=t('city');city.setAttribute('aria-label',t('city'));
 add(box,'button',t('submit'),e=>{
  if(city.value.trim().length<2){city.focus();return}
  run(async()=>{await cloud.join(city.value.trim());el('dialog').close();toast(t('received'))},e.currentTarget)
 });
};
async function showOrders(){
 const uid=account?.uid;const rows=await cloud.list(staff);
 if(!uid||account?.uid!==uid)return;
 const box=modal(t('orders'));if(!rows.length)add(box,'p',t('noOrders'));
 for(const row of rows){
  const r=add(box,'article','');add(r,'strong',t(row.state)+' · '+row.paper+' · '+row.pages+' × '+row.copies+' · '+t(row.sides)+' · '+money(row.estimate));
  add(r,'p',row.id+' · '+row.email);
  const action=(key,handler)=>add(r,'button',t(key),e=>run(handler,e.currentTarget));
  const states=(staff?{requested:['accepted','cancelled'],accepted:['ready','cancelled'],ready:['collected'],awaiting_file:['cancelled']}:{requested:['cancelled'],awaiting_file:['cancelled']})[row.state]||[];
  for(const state of states)action(state,async()=>{if(confirm(t(state)+'?')){await cloud.change(row.id,state);await showOrders()}});
  if(row.upload){
   action('download',async()=>{const link=document.createElement('a');link.href=URL.createObjectURL(await cloud.download(row));link.download=row.id+'.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)});
   action('deleteFile',async()=>{if(confirm(t('deleteFile')+'?')){await cloud.erase(row);r.querySelectorAll('button').forEach(b=>b.remove())}});
  }
 }
}
el('orders').onclick=()=>run(showOrders,el('orders'));
applyLanguage();
