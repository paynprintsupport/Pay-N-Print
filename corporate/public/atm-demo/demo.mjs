import {SAMPLES,makeQuote} from './core.mjs';
const $=id=>document.getElementById(id);
let te=true,stage=0,panel='scanPanel',choice=[],quote=null,timer=null,printed=0,paymentPending=false,finished=false;
const t=(a,b)=>te?a:b;
const names=()=>[t('QR సిద్ధం','QR ready'),t('ఫైల్ ఎంపిక','Choose files'),t('పేమెంట్','Payment'),t('ప్రింటింగ్','Printing'),t('QR మళ్లీ సిద్ధం','QR ready again')];
const panels=['scanPanel','filePanel','optionsPanel','paymentPanel','printPanel','donePanel'];
function show(next,p){stage=next;panel=p;panels.forEach(id=>$(id).hidden=id!==p);drawStage();}
function drawStage(){
 $('stageLabel').textContent=names()[stage];$('phase').textContent=(stage+1)+' / 5';
 document.querySelectorAll('[data-step]').forEach(e=>{const n=Number(e.dataset.step);e.classList.toggle('done',n<stage);e.classList.toggle('current',n===stage);if(n===stage)e.setAttribute('aria-current','step');else e.removeAttribute('aria-current');e.querySelector('span').textContent=n<stage?'✓':String(n+1);});
}
function element(name,text,cls){const e=document.createElement(name);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
function modeName(mode){return mode==='bw'?t('బ్లాక్ & వైట్','Black & white'):t('కలర్ (నమూనా ధర)','Colour (example rate)')}
function money(n){return '₹'+n.toLocaleString('en-IN')}
function choose(){
 $('samples').replaceChildren();
 SAMPLES.forEach(file=>{
  const label=element('label',null,'sample'),check=element('input');check.type='checkbox';check.value=file.id;check.checked=choice.some(f=>f.id===file.id);
  check.addEventListener('change',()=>{if(check.checked)choice.push({...file,copies:1,mode:'bw'});else choice=choice.filter(f=>f.id!==file.id);$('select').disabled=!choice.length;});
  const info=element('span',null,'fileInfo');info.append(element('strong',file.name),element('small',file.pages+' '+t('పేజీలు','pages')+' · A4'));
  label.append(check,element('span',file.type,'fileType'),info);$('samples').append(label);
 });$('select').disabled=!choice.length;
}
function options(){
 $('options').replaceChildren();
 choice.forEach(f=>{
  const item=element('div',null,'optionsItem'),info=element('div',null,'fileInfo');info.append(element('strong',f.name),element('small',f.pages+' '+t('పేజీలు','pages')+' · A4'));
  const controls=element('div',null,'controls'),label=element('label',t('ప్రింట్ విధానం','Print mode')),select=element('select');
  ['bw','colour'].forEach(m=>{const o=element('option',modeName(m));o.value=m;select.append(o)});select.value=f.mode;select.addEventListener('change',()=>f.mode=select.value);label.append(select);
  const copies=element('label',t('కాపీలు','Copies')),input=element('input');input.type='number';input.min='1';input.max='20';input.value=f.copies;input.addEventListener('change',()=>{f.copies=Math.min(20,Math.max(1,Math.floor(Number(input.value)||1)));input.value=f.copies});copies.append(input);
  controls.append(label,copies);item.append(info,controls);$('options').append(item);
 });
}
function receipt(){
 if(!quote)return;$('receipt').replaceChildren();
 quote.lines.forEach(f=>{const l=element('div',null,'receiptLine'),d=element('div');d.append(element('b',f.name),element('small',modeName(f.mode)+' · '+f.pages+' × '+f.copies+' = '+f.sheets+' A4'));l.append(d,element('strong',money(f.amount)));$('receipt').append(l)});$('total').textContent=money(quote.total);
}
function tracking(){
 $('printTitle').textContent=paymentPending?t('నమూనా పేమెంట్ నిర్ధారణ','Confirming demo payment'):t('నమూనా ఆటోమేటిక్ ప్రింటింగ్','Simulated automatic printing');
 $('printText').textContent=paymentPending?t('నమూనా పేమెంట్ పరిశీలిస్తున్నాము…','Checking simulated payment…'):t('నమూనా పేమెంట్ నిర్ధారించబడింది. ప్రింటింగ్ ప్రోగ్రెస్:','Demo payment confirmed. Simulated print progress:');
 const pct=quote?Math.floor(100*printed/quote.sheets):0;$('progress').value=pct;$('printed').textContent=printed+' / '+(quote?.sheets||0)+' '+t('షీట్లు','sheets');$('percentage').textContent=pct+'%';
}
function done(){if(!quote)return;$('doneText').textContent=quote.sheets+' '+t('A4 షీట్ల నమూనా ప్రక్రియ పూర్తయింది.','A4 sheets completed in this simulation.')+' '+t('నిజమైన చెల్లింపు లేదా ప్రింట్ జరగలేదు.','No real payment or printing occurred.');}
function translate(){document.documentElement.lang=te?'te':'en';document.querySelectorAll('[data-te]').forEach(e=>e.textContent=e.dataset[te?'te':'en']);$('lang').textContent=te?'English':'తెలుగు';drawStage();choose();if(panel==='optionsPanel')options();if(quote){receipt();tracking();done()}}
$('lang').addEventListener('click',()=>{te=!te;translate()});
$('start').addEventListener('click',()=>{choice=[];choose();show(1,'filePanel')});
$('select').addEventListener('click',()=>{if(!choice.length)return;options();show(1,'optionsPanel')});
$('backFiles').addEventListener('click',()=>{choose();show(1,'filePanel')});
$('toQuote').addEventListener('click',()=>{try{quote=makeQuote(choice);receipt();show(2,'paymentPanel')}catch{show(1,'optionsPanel')}});
$('backOptions').addEventListener('click',()=>{options();show(1,'optionsPanel')});
$('pay').addEventListener('click',()=>{
 if(panel!=='paymentPanel'||!quote||timer)return;
 paymentPending=true;printed=0;finished=false;show(2,'printPanel');tracking();
 timer=setTimeout(()=>{
  paymentPending=false;show(3,'printPanel');tracking();
  const stepSize=Math.max(1,Math.ceil(quote.sheets/14));
  timer=setInterval(()=>{
   printed=Math.min(quote.sheets,printed+stepSize);tracking();
   if(printed===quote.sheets){clearInterval(timer);timer=null;finished=true;done();show(4,'donePanel');}
  },360);
 },800);
});
$('next').addEventListener('click',()=>{if(!finished)return;choice=[];quote=null;printed=0;finished=false;choose();show(0,'scanPanel')});
translate();

let gatewayState='unchecked';
function renderGateway(){const labels={unchecked:['తనిఖీ చేయండి','Check status'],checking:['తనిఖీ…','Checking…'],ready:['కనెక్షన్ సిద్ధం','Connected'],failed:['కనెక్షన్ పెండింగ్','Connection pending']};$('gatewayResult').textContent=labels[gatewayState][te?0:1];$('gatewayDot').className=gatewayState==='ready'?'green':'amber';}
$('checkGateway').addEventListener('click',async()=>{gatewayState='checking';renderGateway();$('checkGateway').disabled=true;try{const res=await fetch('/api/atm-pilot-agent?check=1',{cache:'no-store'});const data=await res.json();gatewayState=res.ok&&data.pilot===true&&data.agentReachable===true?'ready':'failed';}catch{gatewayState='failed';}finally{renderGateway();$('checkGateway').disabled=false;}});
$('lang').addEventListener('click',renderGateway);renderGateway();
