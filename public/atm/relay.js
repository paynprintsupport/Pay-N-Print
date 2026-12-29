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
export function guide(te){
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
 set('info','PDF, Word, Excel, PowerPoint, JPG లేదా PNG · 10 MB వరకు. ఒక్కో ఆర్డర్‌కు గరిష్ఠంగా 6 షీట్లు. QR కనిపించకపోతే షాపు సిబ్బందిని అడగండి.','PDF, Word, Excel, PowerPoint, JPG or PNG. One file up to 10 MB and up to 6 sheets. Ask the operator if the QR is unavailable.');
 set('home','← హోమ్ పేజీ','← Home');
}

window.addEventListener("hashchange",()=>{if(location.hash.slice(1)!==token)location.reload()});
