import {stationPage} from './station.js';
import {ordersCSV, report} from '/shops/report.js';
const $=id=>document.getElementById(id);
let te=new URLSearchParams(location.search).get('lang')!=='en';
const t=(en,tel)=>te?tel:en;
const money=x=>'₹'+(x/100).toLocaleString('en-IN');
const stamp=time=>new Date(time).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const state=x=>x.paused?'paused':x.expiry&&Date.parse(x.expiry+'T18:30:00Z')<=Date.now()?'expired':'open';
const status=k=>te?({paused:'పాజ్',expired:'గడువు ముగిసింది',open:'సక్రియం',waiting:'వేచి ఉంది',ready:'సిద్ధం',printing:'ప్రింటింగ్',collected:'తీసుకున్నారు',cancelled:'రద్దు',cash:'నగదు',upi:'UPI',refunded:'తిరిగి ఇచ్చారు',unpaid:'చెల్లించలేదు'})[k]||k:k;
function stationHistory(j){
  const v=j.station;
  if(!v)return '—';
  return [v.reviewAt&&t('Check requested','తనిఖీ కోరారు')+' · '+stamp(v.reviewAt),
    v.readyAt&&t('Sheets checked','షీట్లు తనిఖీ చేశారు')+' · '+stamp(v.readyAt),
    v.collectedAt&&t('Pickup PIN verified','పికప్ పిన్ సరిపోయింది')+' · '+stamp(v.collectedAt)].filter(Boolean).join(' / ')||'—';
}
const view=$('view');
let rows=new Map(),cursor=null,query='',filterState='all',working=false,ttl;
function el(tag,content,cls=''){
  const e=document.createElement(tag);e.className=cls;
  if(content!=null)e.append(...(Array.isArray(content)?content:[content]));
  return e;
}
function btn(label,fn,cls=''){
  const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;
}
function box(label,id,type='password',value=''){
  const f=el('input');Object.assign(f,{type,id,required:type!=='date',value});
  if(type==='password'){
    f.autocomplete=id==='current'?'current-password':'new-password';
    f.minLength=id==='code'?64:12;f.maxLength=128;
    if(id==='code')f.autocomplete='off';
  }
  if(type==='number'){f.step='0.01';f.min=id==='rate'?'0.50':'0';f.max=id==='rate'?'200':'1000000';}
  return el('label',[label,f]);
}
function select(label,id,list,value){
  const s=el('select');s.id=id;
  for(const [k,v] of list)s.add(new Option(v,k));
  s.value=value;
  return el('label',[label,s]);
}
function table(head,rows){
  const tb=el('table',[el('thead',el('tr',head.map(v=>el('th',v)))),el('tbody',rows.map(r=>el('tr',r.map(v=>el('td',v)))))]);
  return el('div',tb,'table');
}
function summary(arr){return el('div',arr.map(([k,v])=>el('div',[k,el('b',String(v))])),'summary');}
function notice(msg,ok=false){
  const n=$('notice');n.hidden=!msg;n.textContent=msg||'';n.className=ok?'success':'';
  if(msg)n.scrollIntoView({block:'nearest'});
}
async function run(fn){
  if(working)return;
  working=true;notice();view.inert=true;
  try{await fn();}
  catch(e){
    if(e.message==='expired')return location.reload();
    const errors={login:t('Check your password or setup code.','పాస్‌వర్డ్ లేదా సెటప్ కోడ్ సరిచూడండి.'),
      password:t('Use 12–128 characters and confirm the same password.','12–128 అక్షరాల పాస్‌వర్డ్‌ను రెండుసార్లు ఒకేలా ఇవ్వండి.'),
      changed:t('Shop updated elsewhere. Refresh before saving.','షాపు వివరాలు మారాయి. రిఫ్రెష్ చేయండి.'),
      wait:t('Please wait a minute and retry.','ఒక నిమిషం ఆగి ప్రయత్నించండి.'),
      details:t('Check time, limits, dates and prices.','సమయం, పరిమితులు, తేదీలు, ధరలు తనిఖీ చేయండి.')};
    notice(errors[e.message]||t('Could not load data. Reload this page and try again.','వివరాలు అందలేదు. పేజీ రీలోడ్ చేయండి.'));
  }finally{working=false;view.inert=false;}
}
async function call(action,fields={}){
  const res=await fetch('/api/shops',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-PnP-Shop':'1'},
    body:JSON.stringify({action:'admin'+action,...fields}),signal:AbortSignal.timeout(30000)});
  const v=await res.json();
  if(!res.ok)throw Error(v.error);
  return v;
}
function authForm(mode){
  const first=mode==='Setup',login=mode==='Login';
  const form=el('form');form.id='auth';form.method='post';
  if(first)form.append(box(t('One-time setup code','ఒక్కసారి వాడే సెటప్ కోడ్'),'code'));
  else form.append(box(t('Password','పాస్‌వర్డ్'),'current'));
  if(!login)form.append(box(t('New password · 12+ characters','కొత్త పాస్‌వర్డ్ · కనీసం 12 అక్షరాలు'),'password'),
    box(t('Confirm password','పాస్‌వర్డ్ మళ్లీ ఇవ్వండి'),'confirm'));
  form.append(el('button',first?t('Activate admin account','అడ్మిన్ ఖాతా ప్రారంభించండి'):login?t('Sign in','లాగిన్'):t('Update password','పాస్‌వర్డ్ మార్చండి'),'primary'));
  form.onsubmit=e=>{
    e.preventDefault();run(async()=>{
      if(!login&&$('confirm').value!==$('password').value)throw Error('password');
      await call(mode,{password:$(login?'current':'password').value,code:$('code')?.value,current:login?undefined:$('current')?.value});
      form.reset();await load();
      if(mode==='Password')notice(t('Password updated.','పాస్‌వర్డ్ మారింది.'),true);
    });
  };
  return form;
}
function entry({active,configured}){
  const intro=el('aside',[el('small','PayNPrint  /  Super Admin'),el('h1',t('Manage your print shops','మీ షాపుల నిర్వహణ')),
    el('p',t('Review the shops in your network and manage their access.','అన్ని షాపుల వివరాలు చూసి వాటి యాక్సెస్‌ను నియంత్రించండి.')),
    el('b',t('01   ATM settings, shop access and pricing','01   ATM సెట్టింగులు, షాపుల అనుమతులు, ధరలు')),
    el('b',t('02   Orders and pickup status','02   ఆర్డర్లు, పికప్ స్థితి')),
    el('b',t('03   Receipts and CSV reports','03   వసూళ్లు, CSV రిపోర్టులు'))]);
  const card=el('div',[el('h2',active?t('Owner sign in','అడ్మిన్ లాగిన్'):t('Set up Super Admin','సూపర్ అడ్మిన్ సెటప్'))],'card');
  if(active||configured){
    card.append(el('p',active?t('Owner access only. Signing in ends the previous admin session.','యజమానికి మాత్రమే. లాగిన్ అయితే పాత అడ్మిన్ సెషన్ ముగుస్తుంది.'):
      t('Use your private setup file once. Save the new password securely.','మీ ప్రైవేట్ సెటప్ ఫైల్‌లోని కోడ్‌ను ఒక్కసారి వాడండి. కొత్త పాస్‌వర్డ్ భద్రంగా దాచుకోండి.')),authForm(active?'Login':'Setup'));
  }else card.append(el('p',t('Owner setup is unavailable on this deployment.','ఈ వెర్షన్‌లో అడ్మిన్ సెటప్ అందుబాటులో లేదు.')));
  const section=el('div',[intro,card]);section.id='entry';view.replaceChildren(section);
}
async function load(more=false){
  const data=await call('List',more?{cursor}:{});
  if(!more)rows.clear();
  for(const s of data.shops)rows.set(s.id,s);
  cursor=data.cursor;
  $('logout').hidden=false;
  if(!ttl)ttl=setTimeout(()=>location.reload(),3600000);
  dashboard();
}
function dashboard(){
  const search=el('input');search.id='search';search.type='search';search.placeholder=t('Search shop, ID or link','షాపు, ఐడీ, లింక్ వెతకండి');search.value=query;
  const results=el('div'),metrics=el('div');
  const filter=select('','filterState',[['all',t('All shops','అన్ని షాపులు')],['open',status('open')],['paused',status('paused')],['expired',status('expired')],['soon',t('Expiry within 7 days','7 రోజుల్లో గడువు')],['work',t('Open orders','పెండింగ్ ఆర్డర్లు')]],filterState).lastChild;
  filter.setAttribute('aria-label',t('Filter shops','షాపులు ఫిల్టర్ చేయండి'));filter.onchange=()=>{filterState=filter.value;display()};
  const filtered=()=>[...rows.values()].filter(s=>filterState==='all'||filterState===state(s)||
    (filterState==='work'&&s.open>0)||(filterState==='soon'&&s.expiry&&state(s)==='open'&&Date.parse(s.expiry+'T18:30:00Z')<=Date.now()+7*86400000)).filter(s=>[s.name,s.slug,s.id].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  function display(){
    const shops=filtered(),sum=k=>shops.reduce((total,s)=>total+s[k],0);
    metrics.replaceChildren(summary([[t('Shops shown','కనిపించే షాపులు'),shops.length],[t('Active shops','యాక్టివ్ షాపులు'),shops.filter(s=>state(s)==='open').length],
      [t('Open orders','పెండింగ్ ఆర్డర్లు'),sum('open')],[t('Receipts recorded','నమోదైన వసూళ్లు'),money(sum('received'))]]));
    const headers=[t('Shop','షాపు'),t('Status','స్థితి'),t('Plan','ప్లాన్'),t('Valid through','చివరి తేదీ'),t('Open / Total','పెండింగ్ / మొత్తం'),t('Received','వసూళ్లు'),''];
    results.replaceChildren(shops.length?table(headers,shops.map(s=>[
      el('div',[el('b',s.name),el('br'),s.id]),el('span',status(state(s)),state(s)==='open'?'ready':'waiting'),s.plan,s.expiry||'—',
      s.open+' / '+s.count,money(s.received),btn(t('Manage','వివరాలు'),()=>run(()=>open(s.id)),'primary')])):
      el('p',rows.size?t('No shops match.','షాపులు కనబడలేదు.'):t('Registered shops will appear here.','నమోదైన షాపులు ఇక్కడ కనిపిస్తాయి.'),'empty'));
  }
  search.oninput=()=>{query=search.value;display();};
  const exportAll=()=>report('PayNPrint-shops',[['Shop','ID','Link','Status','Plan','Through','Plan fee (INR)','A4 (INR)','Orders','Open','Collected','Cancelled','Receipts (INR)','Refunds (INR)','Payment first'],
    ...filtered().map(s=>[s.name,s.id,s.slug,state(s),s.plan,s.expiry,s.fee/100,s.rate/100,s.count,s.open,s.done,s.cancelled,s.received/100,s.refunded/100,s.strict?'Yes':'No'])]);
  const more=btn(t('Load more shops','మరిన్ని షాపులు'),()=>run(()=>load(true)));more.id='more';more.hidden=!cursor;
  const manage=btn(t('ATM settings →','ATM సెట్టింగులు →'),()=>run(async()=>stationPage(await call('Station'),{view,t,stamp,el,btn,select,table,summary,run,call,dashboard,notice})));
  manage.id='atmSettings';
  const jump=el('section',[el('div',[el('small','MAHESH XEROX  /  Q12'),el('h2',t('Print ATM · ₹2 per sheet','ప్రింట్ ATM · షీట్‌కు ₹2')),
    el('div',t('QR access, station signal, hours and print results','QR అనుమతి, స్టేషన్ సిగ్నల్, పని వేళలు, ప్రింట్ ఫలితాలు'))]),manage],'stationJump');
  view.replaceChildren(el('div',[el('div',[el('small','Super Admin'),el('h1',t('Network overview','అన్ని షాపుల వివరాలు'))]),
    btn(t('Refresh','రిఫ్రెష్'),()=>run(()=>load()))],'row'),jump,el('h2',t('Shop portals','షాపు పోర్టల్స్'),'portalTitle'),metrics,el('section',[
      el('div',[search,filter,btn(t('Export CSV','CSV డౌన్‌లోడ్'),exportAll)],'row'),results,more,
      el('p',t('Totals and CSV include the shops shown and up to 500 retained orders per shop. Payments are recorded manually.','మొత్తాలు, CSVలో కనిపించే షాపుల ఆర్డర్లు మాత్రమే ఉంటాయి. షాపుకు గరిష్ఠంగా 500 ఆర్డర్లు. వసూళ్లు చేతితో నమోదు చేస్తారు.'),'muted')],'card'),
    el('details',[el('summary',t('Change password','పాస్‌వర్డ్ మార్చండి')),authForm('Password')],'card'));
  display();
}
async function open(id){show(await call('Detail',{id}));}
function show(s){
  const {jobs,history:changes,...short}=s;rows.set(s.id,short);
  const form=el('form');form.id='edit';
  form.append(el('div',[
    select(t('Access','యాక్సెస్'),'access',[['open',status('open')],['paused',status('paused')]],s.paused?'paused':'open'),
    select(t('Subscription','సబ్‌స్క్రిప్షన్'),'plan',['Pilot','Monthly','Annual','Franchise'].map(a=>[a,a]),s.plan),
    box(t('Last day · IST','చివరి తేదీ · IST'),'expiry','date',s.expiry),
    box(t('Plan fee ₹','ప్లాన్ రుసుము ₹'),'fee','number',s.fee/100),box(t('A4 per side ₹','A4 వైపు ధర ₹'),'rate','number',s.rate/100),
    select(t('Online shop orders','షాపు ఆన్‌లైన్ ఆర్డర్లు'),'channel',[['open',t('Accept orders','అనుమతించు')],['auto',t('Only with ready printer','ప్రింటర్ సిద్ధంగా ఉంటేనే')],['stop',t('Pause new orders','కొత్త ఆర్డర్లు ఆపు')]],s.accepting===false?'stop':s.requireAgent?'auto':'open'),
    box(t('Colour per side ₹ · 0 off','కలర్ వైపు ధర ₹ · 0 ఆఫ్'),'colorRate','number',s.colorRate/100),
    box(t('Duplex per sheet ₹ · 0 use side rate','రెండు వైపుల షీట్ ₹ · 0 అయితే వైపు ధర'),'duplexRate','number',s.duplexRate/100),
    select(t('Odd last page','చివరి విడి పేజీ'),'oddSingle',[['yes',t('Single side','ఒక వైపు ధర')],['no',t('Duplex sheet','రెండు వైపుల షీట్ ధర')]],s.oddSingle?'yes':'no'),
    select(t('Max copies','గరిష్ఠ కాపీలు'),'maxCopies',[1,2,3].map(v=>[String(v),String(v)]),String(s.maxCopies)),
    select(t('Max printed sides','గరిష్ఠ ప్రింట్ వైపులు'),'maxSides',Array.from({length:10},(_,i)=>[String(i+1),String(i+1)]),String(s.maxSides))],'fields'),
    el('p',t('These settings affect this shop portal. Manage the separate Q12 station from ATM settings. Colour requires a connected colour printer.','ఈ సెట్టింగులు ఈ షాపు పోర్టల్‌కు వర్తిస్తాయి. Q12 కోసం ATM సెట్టింగులు వాడండి. కలర్ ప్రింటర్ కనెక్ట్ అయి ఉండాలి.'),'muted'),
    el('p',t('Blank date means no expiry. Pausing or expiry blocks shop login and new orders. Plan fees are records only.','తేదీ ఖాళీగా ఉంటే గడువు లేదు. పాజ్ లేదా గడువు ముగిస్తే లాగిన్, కొత్త ఆర్డర్లు ఆగుతాయి. ప్లాన్ ఫీజు నమోదు మాత్రమే.'),'muted'),
    el('button',t('Save changes','మార్పులు సేవ్ చేయండి'),'primary'));
  form.onsubmit=e=>{
    e.preventDefault();
    const paused=$('access').value==='paused',expiry=$('expiry').value;
    const portal={channel:$('channel').value,colorRate:Math.round(100*$('colorRate').value),duplexRate:Math.round(100*$('duplexRate').value),oddSingle:$('oddSingle').value==='yes',maxCopies:+$('maxCopies').value,maxSides:+$('maxSides').value};
    if([portal.colorRate,portal.duplexRate].some(n=>n!==0&&(n<50||n>20000)))return notice(t('Use zero or a rate of ₹0.50–₹200.','0 లేదా ₹0.50 నుంచి ₹200 వరకు ఇవ్వండి.'));
    if((paused||state({expiry})==='expired')&&!confirm(t('Suspend shop access and new orders?','షాపు లాగిన్, కొత్త ఆర్డర్లు ఆపాలా?')))return;
    run(async()=>{
      show(await call('Update',{id:s.id,revision:s.revision,plan:$('plan').value,paused,expiry,fee:Math.round(100*$('fee').value),rate:Math.round(100*$('rate').value),portal}));
      notice(t('Changes saved.','మార్పులు సేవ్ అయ్యాయి.'),true);
    });
  };
  const timeline=x=>[x.plan,x.expiry||'—',money(x.fee),money(x.rate),status(x.paused?'paused':'open'),x.accepting===false?t('orders off','ఆర్డర్లు ఆఫ్'):x.requireAgent?t('auto','ఆటో'):t('orders open','ఆర్డర్లు ఆన్'),t('colour ','కలర్ ')+money(x.colorRate||0),t('duplex ','రెండు వైపులు ')+money(x.duplexRate||0),x.oddSingle?t('odd single','విడిగా'):t('odd duplex','రెండు వైపులు'),t('copies ','కాపీలు ')+(x.maxCopies||3),t('sides ','వైపులు ')+(x.maxSides||10)].join(' · ');
  const link=el('a','/'+s.slug);link.href='/'+s.slug;link.target='_blank';link.rel='noopener noreferrer';
  view.replaceChildren(btn(t('← All shops','← అన్ని షాపులు'),()=>{notice();dashboard();}),
    el('div',[el('h1',s.name),btn(t('Refresh','రిఫ్రెష్'),()=>run(()=>open(s.id)))],'row'),
    el('p',[t('Printer agent','ప్రింటర్ ఏజెంట్')+' · '+(s.agent?.state||'—')+' · '+(s.agent?.seen?stamp(s.agent.seen)+' IST':'—')+
      '   /   '+t('Online orders','ఆన్‌లైన్ ఆర్డర్లు')+' · '+(!s.slug||s.accepting===false||state(s)!=='open'||(s.requireAgent&&s.agent?.state!=='ready')||(s.strict&&!(s.releaseUntil>Date.now()))?t('paused','పాజ్'):s.requireAgent?t('printer ready only','ప్రింటర్ సిద్ధంగా ఉన్నప్పుడే'):t('open','అనుమతి ఉంది'))+
      (s.strict?' · '+t('Payment first','ముందుగా చెల్లింపు')+(s.releaseUntil>Date.now()?' · '+t('Key valid until ','కీ గడువు ')+stamp(s.releaseUntil)+' IST':' · '+t('No key · QR paused','కీ లేదు · QR ఆపివేశారు')):'')+
      (s.colorRate?' · '+t('Colour per side ','కలర్ ఒక్కో వైపు ')+money(s.colorRate)+' · '+(s.agent?.color?t('Colour ready','కలర్ సిద్ధం'):t('Colour unavailable','కలర్ అందుబాటులో లేదు')):'')+
      (s.duplexRate?' · '+money(s.duplexRate)+t(' per duplex sheet',' రెండు వైపుల షీట్‌కు'):'')]),
    el('div',[s.id+' · '+status(state(s))+' · ',s.slug?link:t('No public link','లింక్ లేదు')]),
    summary([[t('Orders','ఆర్డర్లు'),s.count],[t('Picked up','తీసుకున్నారు'),s.done],[t('Received','వసూలు'),money(s.received)],[t('Refunds','తిరిగి ఇచ్చినవి'),money(s.refunded)]]),
    el('section',[el('h2',t('Shop settings','షాపు సెట్టింగులు')),form],'card'),
    el('section',[el('div',[el('h2',t('Orders','ఆర్డర్లు')),btn('CSV ↓',()=>ordersCSV(s))],'row'),
      jobs.length?table([t('Order','ఆర్డర్'),'IST',t('Pages × copies','పేజీలు × కాపీలు'),t('Estimate','అంచనా'),t('Status','స్థితి'),t('Receipt','వసూలు'),t('Confirmed by','నమోదు చేసినవారు'),t('Print authorization · IST','ప్రింట్ అనుమతి · IST'),t('Windows Station · IST','విండోస్ స్టేషన్ · IST')],
        jobs.map(j=>[j.ref,stamp(j.created),j.pages+' × '+j.copies+' · '+(j.color?t('Colour','కలర్'):t('B&W','నలుపు తెలుపు')),money(j.amount),status(j.status),status(j.receipt),j.confirmedBy||'—',j.claimedAt?stamp(j.claimedAt):j.strict?t('Not issued','ఇవ్వలేదు'):'—',stationHistory(j)])):el('p',t('No orders yet.','ఆర్డర్లు లేవు.'))],'card'),
    el('details',[el('summary',t('Admin changes · last 50','అడ్మిన్ మార్పులు · చివరి 50')),table(['IST',t('Before','ముందు'),t('After','తరువాత')],changes.map(c=>[stamp(c.time),timeline(c.before),timeline(c.after)]))],'card'));
  window.scrollTo(0,0);
}
$('lang').textContent=t('తెలుగు','English');$('lang').onclick=()=>location.search=te?'?lang=en':'?lang=te';
$('shops').textContent=t('Shop login','షాపు లాగిన్');$('shops').href='/shops?lang='+t('en','te');
document.documentElement.lang=t('en','te');
$('logout').textContent=t('Sign out','లాగౌట్');
$('logout').onclick=()=>run(async()=>{await call('Logout');location.reload();});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
run(async()=>{const v=await call('State');if(v.authenticated)await load();else entry(v);});
