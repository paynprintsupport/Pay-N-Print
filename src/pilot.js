import './style.css';
import './pilot.css';
import {createIcons,FilePlus2,Layers,RefreshCw,FileUp,ChevronRight} from 'lucide';
import {lineQuote} from './pricing.mjs';
import {MAX_BYTES,newOrder,advance,steps,ensure} from './workflow.mjs';
createIcons({icons:{FilePlus2,Layers,RefreshCw,FileUp,ChevronRight}});
const el=id=>document.getElementById(id);
const put=(id,v)=>{el(id).textContent=v};
const amount=n=>'₹'+(n/100).toLocaleString('en-IN');
let en=false;
try{en=JSON.parse(localStorage.getItem('pnp.language'))==='en'}catch{}
const t=(te,english)=>en?english:te;
const stateName=s=>({
  pending:t('చెల్లించాలి','Awaiting payment'),paid:t('చెల్లింపు పరీక్ష పూర్తయింది','Test paid'),
  queued:t('క్యూలో ఉంది','Queued'),simulated:t('ప్రింట్ పరీక్ష పూర్తయింది','Print simulated'),
  collected:t('అందుకున్నారు','Collected'),cancelled:t('రద్దయింది','Cancelled')
})[s];
const hint=s=>({
  pending:t('ధర చూసి టెస్ట్ చెల్లింపు చేయండి.','Review the estimate before test payment.'),
  paid:t('సిబ్బంది ఆర్డర్‌ను క్యూకి పంపాలి.','Staff can now release the order to the print queue.'),
  queued:t('ప్రింట్ ఏజెంట్ పరీక్ష కోసం వేచి ఉంది.','Waiting for the dry-run agent.'),
  simulated:t('కాగితం వాడలేదు. సిబ్బంది డెలివరీని నమోదు చేయవచ్చు.','No paper used. Staff can now confirm collection.'),
  collected:t('పరీక్ష పూర్తయింది.','Test order complete.'),
  cancelled:t('ఈ ఆర్డర్‌ను క్యూకి పంపలేరు.','This order cannot enter the queue.')
})[s];
const local=import.meta.env.VITE_PNP_SERVER!=='true'&&import.meta.env.MODE!=='emulator';
let cloud=null,role=local?'customer':'',busy=false,rows=[],pdf=null,filter='all',orderKey='',failure='',pendingRead=0;
const jobs=new Map();
const staff=()=>role==='staff';
const add=(parent,tag,label,kind='')=>{
  const item=document.createElement(tag);item.textContent=label;item.className=kind;parent.append(item);return item;
};
function action(parent,label,handler,css='',pressed){
  const button=add(parent,'button',label,css);
  if(pressed!==undefined)button.setAttribute('aria-pressed',String(pressed));
  button.onclick=()=>work(handler);
  return button;
}
const errorText=code=>({
 pdf:t('512 KB లోపు, 100 పేజీల వరకు పాస్‌వర్డ్ లేని PDF వాడండి.','Choose a readable PDF up to 512 KB and 100 pages without a password.'),
 forbidden:t('ఈ ఖాతాకు అనుమతి లేదు.','This account does not have permission.'),
 unavailable:t('టెస్ట్ సర్వర్ అందుబాటులో లేదు.','Test server unavailable.'),
 invalid:t('ప్రింట్ వివరాలు సరిచూడండి.','Check the print settings.'),
 reconcile:t('చెల్లింపు స్థితిని సిబ్బందితో తనిఖీ చేయండి. మళ్లీ చెల్లించవద్దు.','Ask the operator to check this payment before retrying.'),
 payment:t('చెల్లింపు నిర్ధారణ కాలేదు. మళ్లీ స్థితి చూడండి.','Payment unconfirmed. Check payment status before retrying.'),
 conflict:t('స్థితి మారింది. రిఫ్రెష్ చేయండి.','The status changed. Refresh the queue.'),
 signin:t('మళ్లీ లాగిన్ చేయండి.','Sign in again.')
})[code]||t('స్థితి చూడటానికి మళ్లీ లోడ్ చేయండి.','Could not complete the action. Refresh to check its status.');
function refreshLock(){
  document.querySelectorAll('button,select,input').forEach(x=>x.disabled=busy);
  quote();
}
async function work(fn){
  if(busy)return;
  busy=true;failure='';put('message','');refreshLock();
  try{await fn()}catch(e){failure=e?.message||'failed'}
  finally{busy=false;render();refreshLock()}
}
function quote(){
  const copies=el('qty').valueAsNumber;
  el('minus').disabled=busy||copies<=1;el('plus').disabled=busy||copies>=20;
  put('docTitle',pdf?.name||t('PDF ఎంచుకోండి','Choose a PDF'));
  put('docHint',pdf?pdf.pages+' '+t('పేజీలు','pages')+' · '+Math.ceil(pdf.size/1024)+' KB':t('లేదా 5 పేజీల నమూనా వాడండి','Or try the five-page sample'));
  let q;
  try{
    ensure(pdf&&copies<=20);
    q=lineQuote(pdf.pages,copies,el('paper').value,document.querySelector('[name=sides]:checked').value);
  }catch{}
  put('details',q?q.impressions+' '+t('ప్రింట్లు','printed sides')+' · '+q.sheets+' '+t('కాగితాలు','sheets'):t('PDF ఎంచుకుంటే ధర కనిపిస్తుంది','Select a PDF to calculate the total'));
  put('price',q?amount(q.amount):'—');
  const deliver=cloud?.station&&q?.paper==='A4'&&q.copies<=3&&q.impressions<=10;
  el('stationAgreement').hidden=!deliver;
  if(!deliver)el('stationAgree').checked=false;
  el('place').disabled=busy||!q||(!local&&!el('agree').checked);
  return q;
}
async function select(file){
  const token=++pendingRead;
  pdf=null;orderKey='';el('agree').checked=false;el('stationAgree').checked=false;el('upload').value='';
  ensure(file.size<=MAX_BYTES&&file.size>0&&/\.pdf$/i.test(file.name),'pdf');
  const buf=new Uint8Array(await file.arrayBuffer());
  ensure(new TextDecoder().decode(buf.slice(0,5))==='%PDF-','pdf');
  const {PDFDocument}=await import('pdf-lib');
  const doc=await PDFDocument.load(buf,{updateMetadata:false,throwOnInvalidObject:true}).catch(()=>null);
  const pages=doc?.getPageCount();
  ensure(pages>=1&&pages<=100,'pdf');
  if(token===pendingRead)pdf={name:file.name,size:file.size,pages,buf};
}
async function sample(){
  const {PDFDocument}=await import('pdf-lib');
  const doc=await PDFDocument.create();
  for(let i=1;i<=5;i++){
    const page=doc.addPage([595,842]);
    page.drawText('PayNPrint / Sample document',{x:56,y:730,size:23});
    page.drawText('Page '+i+' of 5',{x:56,y:685,size:15});
  }
  await select(new File([await doc.save()],'PayNPrint-sample.pdf',{type:'application/pdf'}));
}
function clearPdf(){
  pdf=null;orderKey='';pendingRead++;el('agree').checked=false;el('stationAgree').checked=false;el('upload').value='';
}
async function refresh(){
  if(local)rows=[...jobs.values()].reverse().filter(r=>r.expires>Date.now());
  else if(cloud?.active()){
    const result=await cloud.call('list');
    rows=result.rows;role=result.role;
  }else{rows=[];role=''}
}
function encode(data){
  let raw='';
  for(let i=0;i<data.length;i+=8192)raw+=String.fromCharCode(...data.subarray(i,i+8192));
  return btoa(raw);
}
async function place(){
  const q=quote();ensure(q&&pdf&&(local||el('agree').checked));
  if(!orderKey)orderKey=crypto.randomUUID().replaceAll('-','');
  const id=orderKey;
  if(local)jobs.set(id,newOrder({...q,id,owner:'demo',mode:'demo'}));
  else await cloud.call('create',{id,copies:q.copies,paper:q.paper,sides:q.sides,consent:true,stationConsent:el('stationAgree').checked,pdf:encode(pdf.buf)});
  clearPdf();filter='all';await refresh();
  if(innerWidth<=850)el('board').scrollIntoView({block:'start'});
}
async function move(row,kind){
  if(local){
    const actor={role:kind==='simulate'?'agent':role,uid:'demo'};
    jobs.set(row.id,advance(jobs.get(row.id),actor,kind));
    await refresh();return;
  }
  try{
    if(kind==='pay'&&row.mode==='razorpay-test'){
      const {checkout}=await import('./pilot-auth.js');
      const result=await checkout(await cloud.call('checkout',{id:row.id}));
      if(result)await cloud.call('verify',{...result,id:row.id});
    }else await cloud.call(kind,{id:row.id});
  }finally{await refresh()}
}
function showOrder(row){
  const article=add(el('orders'),'article','');
  const top=add(article,'div','','jobTop');
  add(top,'b','#'+row.id.slice(0,8).toUpperCase()+'  ·  '+amount(row.amount));
  add(top,'span',row.paymentHold?t('చెల్లింపు తనిఖీ అవసరం','Payment on hold'):stateName(row.state),'badge '+(row.paymentHold?'pending':row.state));
  add(article,'p',[row.paper,row.pages+' × '+row.copies,row.sheets+' '+t('కాగితాలు','sheets'),
    row.sides==='double'?t('రెండు వైపులు','Both sides'):t('ఒక వైపు','One side'),
    new Date(row.created).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'})+' IST'].join('   ·   '),'meta');
  if(row.stationConsent)add(article,'p',t('స్టేషన్ ఇన్‌బాక్స్ · నమూనా మాత్రమే','Station inbox · Paperless test'),'hint');
  if(row.paymentHold){
    add(article,'p',t('చెల్లింపు వివరాలు సరిపోలలేదు. మళ్లీ చెల్లించవద్దు. సిబ్బంది తనిఖీ చేయాలి.',
      'Payment details changed. Delivery is paused. Do not pay again.'),'hint');
    if(staff())action(add(article,'div','','jobFoot'),
      t('చెల్లింపును మళ్లీ తనిఖీ చేయండి','Recheck payment'),()=>move(row,'recheck'),'primary');
    return;
  }
  const track=add(article,'div','','flow');
  for(let i=0;i<steps.length;i++)add(track,'i','',i<=steps.indexOf(row.state)?'on':'');
  const waiting=row.state==='pending'&&row.checkoutStarted;
  add(article,'p',waiting?t('చెల్లింపు నిర్ధారణ కోసం వేచి ఉన్నాం. డబ్బు కట్ అయితే మళ్లీ చెల్లించవద్దు. స్థితి చూడండి.',
    'Waiting for confirmation. If you were charged, check the status and avoid paying again.'):hint(row.state),'hint');
  const buttons=add(article,'div','','jobFoot');
  const next=(kind,label,style='primary')=>action(buttons,label,()=>move(row,kind),style);
  if(!staff()&&row.state==='pending'){
    if(waiting){
      next('reconcile',t('చెల్లింపు స్థితి','Check payment'));
      next('pay',t('టెస్ట్ చెకౌట్ మళ్లీ తెరవండి','Reopen test checkout'),'');
    }else{
      next('pay',row.mode==='demo'?t('డెమో చెల్లింపు · ₹0','Simulate payment · ₹0'):t('Razorpay టెస్ట్','Razorpay test'));
      next('cancel',t('రద్దు','Cancel'),'');
    }
  }
  if(staff()&&row.state==='paid')next('release',t('క్యూకి పంపండి','Release to queue'));
  if(staff()&&row.state==='queued'&&local)next('simulate',t('ప్రింట్ పరీక్ష','Simulate print'));
  if(staff()&&row.state==='simulated')next('collect',t('అందుకున్నట్లు నమోదు','Mark collected'));
}
async function switchRole(next){
  filter='all';clearPdf();rows=[];role='';
  if(local)role=next;
  else{
    if(cloud.active())await cloud.logout();
    if(next)await cloud.login(next);
  }
  await refresh();
}
function render(){
  document.documentElement.lang=en?'en':'te';
  const demo=local||cloud?.emulator;
  const labels={
    back:t('కాలిక్యులేటర్','Calculator'),lang:en?'తెలుగు':'English',
    notice:local?t('డెమో మాత్రమే. పేజీ రీలోడ్ చేస్తే ఆర్డర్లు పోతాయి. డబ్బు కట్ కాదు, ప్రింట్ రాదు.','Browser demo · Orders clear on reload. No money is charged and no paper is used.'):
      t('పరీక్ష కోసం మాత్రమే. నమూనా PDFలు వాడండి. నిజమైన చెల్లింపులు, ప్రింట్లు లేవు.','Test mode · Use sample PDFs only. No actual charges or physical printing.'),
    eyebrow:'PayNPrint   /   '+t('శ్రీశైలం','Srisailam'),heading:staff()?t('ప్రింట్ కౌంటర్','Print desk'):t('ప్రింట్ ఆర్డర్','Print order'),
    formTitle:t('ప్రింట్ వివరాలు','Print settings'),sample:t('నమూనా వాడండి','Use sample PDF'),
    copyLabel:t('కాపీలు','Copies'),paperLabel:t('పేపర్ సైజు','Paper size'),sidesLabel:t('ప్రింట్ విధానం','Print sides'),
    one:t('ఒక వైపు','One side'),both:t('రెండు వైపులు','Both sides'),quoteLabel:t('అంచనా ధర','Estimated total'),
    stationConsent:t('సిబ్బంది అనుమతి తర్వాత ఈ నమూనా PDFను టెస్ట్ స్టేషన్‌కు పంపండి. ప్రింట్ రాదు.','After staff release, send my sample PDF to the test station for a paperless review.'),
    consentText:t('ఈ నమూనా PDFను టెస్ట్ సర్వర్‌కు పంపడానికి అంగీకరిస్తున్నాను.','I agree to send this sample PDF to the test server.'),
    place:t('టెస్ట్ ఆర్డర్ సృష్టించండి','Create test order'),limits:t('బ్లాక్ & వైట్ · 512 KB వరకు · 100 పేజీలు · 20 కాపీలు','Black & white · Up to 512 KB, 100 pages and 20 copies'),
    boardTitle:staff()?t('ఆర్డర్ల జాబితా','Order queue'):t('నా ఆర్డర్లు','My orders'),refreshText:t('రిఫ్రెష్','Refresh'),
    foot:t('నమూనా ధరలు మాత్రమే','Sample rates only'),privacy:local?t('PDF మీ పరికరంలోనే ఉంటుంది.','PDFs stay on your device.'):t('ప్రింట్ పరీక్ష లేదా రద్దు తర్వాత PDF తొలగిస్తాం.','PDF removed after simulation or cancellation.'),
    message:failure?errorText(failure):''
  };
  for(const [key,value] of Object.entries(labels))put(key,value);
  el('approval').hidden=local;
  el('workspace').hidden=!role;el('new').hidden=staff();el('board').classList.toggle('wide',staff());
  for(const id of ['gate','roles','stats','filters','orders'])el(id).replaceChildren();
  if(!role){
    const gate=add(el('gate'),'section','','panel empty');
    add(gate,'h2',t('టెస్ట్ లాగిన్','Pilot sign-in'));
    add(gate,'p',failure?errorText(failure):t('అనుమతి ఉన్న ఖాతాతో లాగిన్ చేయండి.','Choose an authorized test account.'));
    const picks=add(gate,'div','','account');
    if(cloud?.active())action(picks,t('లాగ్ అవుట్','Sign out'),()=>switchRole(''));
    else if(cloud?.emulator){
      action(picks,'Test customer',()=>switchRole('customer'));
      action(picks,'Test staff',()=>switchRole('staff'));
    }else if(cloud)action(picks,t('Google లాగిన్','Sign in with Google'),()=>switchRole('customer'));
    return;
  }
  if(demo){
    for(const key of ['customer','staff'])action(el('roles'),key==='customer'?t('కస్టమర్','Customer'):t('సిబ్బంది','Staff'),()=>{if(role!==key)return switchRole(key)},'',role===key);
  }else action(el('roles'),t('లాగ్ అవుట్','Sign out'),()=>switchRole(''));
  if(staff()){
    const count=s=>rows.filter(r=>r.state===s).length;
    for(const [state,label] of [['paid',t('అనుమతి కోసం','To release')],['queued',t('క్యూలో','In queue')],['simulated',t('డెలివరీ కోసం','To collect')]]){
      const box=add(el('stats'),'div',label);add(box,'strong',count(state));
    }
    for(const key of ['all','paid','queued','simulated','collected'])action(el('filters'),key==='all'?t('అన్నీ','All'):stateName(key),()=>{filter=key},'',filter===key);
  }
  const visible=rows.filter(r=>filter==='all'||r.state===filter);
  if(!visible.length){
    const empty=add(el('orders'),'div','','empty');
    const img=add(empty,'img','');img.src='/printer.webp';img.alt='';
    add(empty,'strong',t('ఇక్కడ ఆర్డర్లు లేవు','No orders here yet'));
    add(empty,'p',staff()?t('చెల్లింపు తర్వాత ఆర్డర్‌ను క్యూకి పంపవచ్చు.','Release a paid order to begin a print simulation.'):t('నమూనా PDFతో ఆర్డర్ సృష్టించి దాని స్థితిని చూడండి.','Create a test order with the sample PDF to track its progress here.'));
  }else visible.forEach(showOrder);
  quote();
}
el('sample').onclick=()=>work(sample);
el('choose').onclick=()=>el('upload').click();
el('upload').onchange=()=>{const file=el('upload').files[0];if(file)work(()=>select(file))};
el('lang').onclick=()=>{
  en=!en;try{localStorage.setItem('pnp.language',JSON.stringify(en))}catch{}render();
};
el('place').onclick=()=>work(place);
el('refresh').onclick=()=>work(async()=>{
  if(!local&&cloud?.active()){
    try{await refresh()}catch(e){rows=[];role='';throw e}
  }else await refresh();
});
function update(){orderKey='';quote()}
for(const id of ['plus','minus'])el(id).onclick=()=>{el('qty').value=Math.max(1,Math.min(20,(parseInt(el('qty').value)||1)+(id==='plus'?1:-1)));update()};
document.querySelectorAll('#new input:not([type=file]),#paper').forEach(item=>item.oninput=update);
render();
if(!local)work(async()=>{
  const {connect}=await import('./pilot-auth.js');cloud=await connect();await refresh();
  setInterval(async()=>{
    if(!busy&&role&&!document.hidden){
      const saved=role;
      try{
        const result=await cloud.call('list');
        if(!busy&&saved===role&&result.role===role&&JSON.stringify(result.rows)!==JSON.stringify(rows)){
          rows=result.rows;render();
        }
      }catch{if(!busy&&saved===role){rows=[];role='';failure='signin';render()}}
    }
  },10000);
});
