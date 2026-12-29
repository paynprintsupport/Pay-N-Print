const valid=s=>/^[0-9a-f]{64}$/.test(s||'');
const token=location.hash.slice(1);
export const gate=valid(token)?token:'';
let publicKey='';
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
let id='';
if(gate){
 try{id=sessionStorage.getItem('pnp-session:'+gate)}catch{}
 if(!valid(id))id=random();
 try{sessionStorage.setItem('pnp-session:'+gate,id)}catch{}
}
function b64(data){
 const bytes=new Uint8Array(data);let raw='';
 for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return btoa(raw);
}
async function post(action,extra={}){
 const res=await fetch('/api/atm',{method:'POST',headers:{'Content-Type':'application/json','X-PNP-ATM':'1'},
   credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(40000),
   body:JSON.stringify({action,gate,client:id,...extra})});
 if(res.status===423)throw Error('paused');
 if(!res.ok)throw Error('Station unavailable');
 return res.json();
}
export async function request(action,key,body,copies,amount){
 if(!gate||!valid(id)||key&&key!==id)throw Error();
 let v;
 if(action==='submit'){
  const pages=body.size/1811208;
  if(!publicKey||!Number.isInteger(pages)||pages<1||pages>5||copies<1||copies>3||pages*copies>6||amount!==pages*copies*200)throw Error();
  const pub=await crypto.subtle.importKey('spki',Uint8Array.from(atob(publicKey),c=>c.charCodeAt(0)),{name:'RSA-OAEP',hash:'SHA-256'},false,['wrapKey']);
  const aes=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt']);
  const wrapped=b64(await crypto.subtle.wrapKey('raw',aes,pub,{name:'RSA-OAEP'}));
  for(let i=0;i<pages;i++){
   const bytes=await body.slice(1811208*i,1811208*(i+1)).arrayBuffer();
   const iv=crypto.getRandomValues(new Uint8Array(12));
   const additionalData=new TextEncoder().encode([gate,i,pages,copies].join('|'));
   const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},aes,bytes);
   new Uint8Array(bytes).fill(0);
   const data=new Uint8Array(encrypted.byteLength+12);data.set(iv);data.set(new Uint8Array(encrypted),12);
   await post('page',{i,data:b64(data)});
  }
  v=await post('submit',{pages,copies,amount,wrapped});
 }else{
  v=await post(action);
  if(action==='leave')v={state:'released'};
 }
 if(v.publicKey)publicKey=v.publicKey;
 return {ok:true,status:200,json:async()=>({...v,mode:'live-upi',key:id})};
}
let info,checking=false,currentTe=true;
async function refresh(){
 if(gate||checking)return;
 checking=true;guide(currentTe);
 try{
  const r=await fetch('/api/atm',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error();
  info=await r.json();
 }catch{info={state:'unknown'}}
 checking=false;guide(currentTe);
}
if(!gate){
 document.getElementById('refreshState').onclick=refresh;
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 queueMicrotask(refresh);
}
export function guide(te){
 currentTe=te;
 document.documentElement.lang=te?'te':'en';
 const $=id=>document.getElementById(id);
 $('scanGuide').hidden=false;
 const set=(id,a,b)=>$(id).textContent=te?a:b;
 set('lang','English','తెలుగు');
 set('gateTitle','షాపులో QR స్కాన్ చేయండి','Scan the QR at the shop');
 set('gateText','ప్రింటర్ స్క్రీన్‌పై ఉన్న QRను ఫోన్ కెమెరాతో స్కాన్ చేస్తే మీ ఫైల్ ఎంచుకునే పేజీ తెరుచుకుంటుంది.','Use your phone camera to scan the code on the printer screen. Your private file selection page opens on your phone.');
 set('cost','A4 · నలుపు తెలుపు · షీట్‌కు ₹2','A4 · Black & white · ₹2 per sheet');
 const steps=te?['ఫైల్ ఎంచుకుని ప్రివ్యూ, పేజీలు, కాపీలు చూడండి.','మొత్తం చూసి PhonePe లేదా Google Payతో ఒక్కసారి చెల్లించండి.','చెల్లింపు నిర్ధారణ తర్వాత ప్రింట్ వస్తుంది. ట్రేలో మీ షీట్లు తీసుకోండి.']:['Choose a file and check the preview, pages and copies.','Check the amount and pay once with PhonePe or Google Pay.','After verification, collect your sheets from the printer tray.'];
 $('how').querySelectorAll('li').forEach((item,i)=>item.textContent=steps[i]);
 const state=checking?'loading':info?.state||'unknown';
 const names={
  loading:['కనెక్షన్ తనిఖీ చేస్తున్నాం…','Checking the station…'],
  connected:['స్టేషన్ కనెక్ట్ అయింది · స్క్రీన్‌పై QR చూడండి','Station connected · Check the screen for a QR'],
  waiting:['తదుపరి QR కోసం ఆగండి','Wait for the next QR'],
  unknown:['స్టేషన్ కనెక్షన్ నిర్ధారణ కాలేదు. స్క్రీన్ చూడండి.','Connection unconfirmed. Check the station screen.'],
  busy:['ఆర్డర్ నడుస్తోంది. కొత్త QR కోసం ఆగండి.','In use. Wait for the next QR.'],
  paper:['పేపర్ వేసే వరకు విరామం','Paused for a paper refill'],
  service:['మెషిన్ నిర్వహణ కోసం విరామం','Paused for maintenance'],
  break:['ప్రస్తుతం కొత్త స్కాన్లు ఆపివేశారు','New scans are paused'],
  hours:['ప్రస్తుతం పని వేళలు కావు','Outside service hours']
 };
 if(['paper','break','service','hours'].includes(state)){
  set('gateTitle','ప్రస్తుతం కొత్త ప్రింట్లు తీసుకోవడం లేదు','New prints are paused');
  set('gateText','సేవ తిరిగి ప్రారంభమైనప్పుడు మెషిన్ స్క్రీన్‌పై కొత్త QR స్కాన్ చేయండి. ఇప్పటికే చెల్లించినట్లయితే సిబ్బందిని అడగండి.','Scan the new code on the machine when service resumes. If you have already paid, ask the operator for help.');
 }else if(['busy','waiting'].includes(state)){
  set('gateTitle','తదుపరి QR కోసం ఆగండి','Wait for the next QR');
  set('gateText','మీ వంతు వచ్చినప్పుడు మెషిన్ స్క్రీన్‌పై కొత్త QR స్కాన్ చేయండి.','When it is your turn, scan the new code on the machine screen.');
 }
 $('availability').dataset.state=state;
 set('machine',...(names[state]||names.unknown));
 $('hours').textContent=info?.from?info.from+' – '+info.to+' IST':'';
 $('refreshState').disabled=checking;
 set('refreshState','మళ్లీ చూడండి','Refresh');
 const n=info?.sheets||6,c=info?.copies||3;
 set('info','PDF, Word, Excel, PowerPoint, JPG లేదా PNG · 10 MB వరకు. గరిష్ఠ కాపీలు '+c+'. కాపీలతో కలిపి గరిష్ఠ షీట్లు '+n+'.','PDF, Word, Excel, PowerPoint, JPG or PNG. One file up to 10 MB. Max copies '+c+' · Max sheets including copies '+n+'.');
 set('supportLabel','డబ్బు కట్ అయి ప్రింట్ రాలేదా?','Charged but no print?');
 set('supportText','మళ్లీ చెల్లించకండి. ఫోన్‌లోని ఆర్డర్ కోడ్, మొత్తం, సమయం షాపు సిబ్బందికి చూపించండి. PIN లేదా OTP చెప్పవద్దు.','Do not pay again. Show staff the order code, amount and time. Never share a PIN or OTP.');
 set('home','← హోమ్ పేజీ','← Home');
}

window.addEventListener("hashchange",()=>{if(location.hash.slice(1)!==token)location.reload()});
