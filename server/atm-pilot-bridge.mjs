// A narrow, test-only production bridge to this project's protected Preview.
// No Firebase, Razorpay or Vercel bypass credentials are stored here.
const PREVIEW='https://pay-n-print-git-only-atm-v2-pay-n-print.vercel.app';
const HOSTS=new Set(['www.paynprint.shop','paynprint.shop']);
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const MACHINE=/^[A-Za-z0-9_-]{43}$/;
const HEX64=/^[a-f0-9]{64}$/;
const OPS=new Set(['probe','poll','event','relayRead','relayResult']);
const signature=s=>typeof s==='string'&&HEX64.test(s);
const uid=s=>typeof s==='string'&&UUID.test(s);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const error=(status,msg)=>response({error:msg},status);
const jsonType=v=>/^application\/json(?:;|$)/i.test(v||'');
class BridgeError extends Error { constructor(status,message){super(message);this.status=status;} }
const fail=(status,message)=>{throw new BridgeError(status,message);};
async function readBounded(message,maxBytes){
 const len=message.headers.get('content-length');if(len&&Number(len)>maxBytes)fail(413,'Request too large.');
 if(!message.body)return new Uint8Array();
 const reader=message.body.getReader();let length=0;const chunks=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>maxBytes){await reader.cancel();fail(413,'Request too large.');}chunks.push(value);}}
 finally{reader.releaseLock();}
 const data=new Uint8Array(length);let offset=0;for(const v of chunks){data.set(v,offset);offset+=v.length;}return data;
}
function parseJSON(raw){try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));}catch{fail(400,'Invalid JSON.');}}
function keys(o,allowed){return Object.keys(o).every(k=>allowed.includes(k));}
const base=['kioskId','machineSecret'];
export function agentPayload(op,b){
 if(!OPS.has(op)||!object(b)||!uid(b.kioskId)||typeof b.machineSecret!=='string'||!MACHINE.test(b.machineSecret))fail(400,'Invalid machine request.');
 const out={kioskId:b.kioskId,machineSecret:b.machineSecret};
 if(op==='probe'){if(!keys(b,base))fail(400,'Invalid probe.');return out;}
 if(op==='poll'){
  if(!keys(b,[...base,'ready','colour','relayReady'])||!['ready','colour','relayReady'].every(k=>typeof b[k]==='boolean'))fail(400,'Invalid heartbeat.');
  return {...out,ready:b.ready,colour:b.colour,relayReady:b.relayReady};
 }
 if(!uid(b.jobId)||!uid(b.claimId))fail(400,'Invalid job claim.');
 out.jobId=b.jobId;out.claimId=b.claimId;
 const claimKeys=[...base,'jobId','claimId'];
 if(op==='event'){
  if(!keys(b,[...claimKeys,'status','printedSheets','message'])||!['printing','completed','print_review'].includes(b.status)||!integer(b.printedSheets,0,10000)||typeof(b.message??'')!=='string'||(b.message??'').length>200)fail(400,'Invalid print progress.');
  return {...out,status:b.status,printedSheets:b.printedSheets,message:b.message??''};
 }
 if(op==='relayRead'){
  if(!keys(b,[...claimKeys,'fileId','index'])||!uid(b.fileId)||!integer(b.index,0,19))fail(400,'Invalid relay request.');
  return {...out,fileId:b.fileId,index:b.index};
 }
 if(!keys(b,[...claimKeys,'files','error']))fail(400,'Invalid conversion result.');
 if(b.error===true){if(b.files!==undefined)fail(400,'Invalid conversion result.');return {...out,error:true};}
 if(b.error!==undefined||!Array.isArray(b.files)||b.files.length<1||b.files.length>10)fail(400,'Invalid conversion result.');
 const seen=new Set();
 return {...out,files:b.files.map(f=>{if(!object(f)||!keys(f,['fileId','pages','sha256'])||!uid(f.fileId)||seen.has(f.fileId)||!integer(f.pages,1,50)||typeof f.sha256!=='string'||!HEX64.test(f.sha256))fail(400,'Invalid conversion file.');seen.add(f.fileId);return {fileId:f.fileId,pages:f.pages,sha256:f.sha256};})};
}
function webhookPayload(raw){
 const b=parseJSON(raw),order=b?.payload?.order?.entity;
 if(!object(b)||b.event!=='order.paid'||!object(order)||typeof order.id!=='string'||!/^order_[A-Za-z0-9]+$/.test(order.id)||!uid(order.receipt))fail(400,'Unsupported test webhook.');
}
function access(request,environment){
 const url=new URL(request.url);
 if(environment!=='production'||!HOSTS.has(url.hostname)||url.protocol!=='https:')fail(503,'Test gateway is available only on the public shop domain.');
 return url;
}
// Best-effort local throttling, not a substitute for machine authentication or provider-level safeguards.
const windows=new Map();
function limit(key,n,now=Date.now()){
 let w=windows.get(key);
 if(!w||now>=w.until){if(windows.size>4000)windows.clear();w={until:now+60000,count:0};windows.set(key,w);}
 if(++w.count>n)fail(429,'Please retry shortly.');
}
function source(request){return (request.headers.get('x-vercel-forwarded-for')||request.headers.get('x-forwarded-for')||'unknown').split(',')[0].slice(0,80);}
async function relay(path,body,getToken,fetchImpl,extra={}){
 let token;try{token=await getToken();}catch{fail(503,'Preview authorization unavailable.');}
 if(typeof token!=='string'||!token)fail(503,'Preview authorization unavailable.');
 let upstream;
 try{upstream=await fetchImpl(PREVIEW+path,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','x-vercel-trusted-oidc-idp-token':token,...extra},body,signal:AbortSignal.timeout(28000)});}
 catch{fail(503,'Preview connection unavailable.');}
 if(!jsonType(upstream.headers.get('content-type')))fail(503,'Preview connection is protected or unavailable.');
 let data;
 try{const raw=await readBounded(upstream,1200000);data=parseJSON(raw);}catch{fail(503,'Invalid preview response.');}
 if(!object(data))fail(503,'Invalid preview response.');
 return {status:upstream.status,data};
}
let probeCache=null,probePromise=null;
async function health(getToken,fetchImpl){
 if(probeCache&&Date.now()<probeCache.until)return probeCache.data;
 if(probePromise)return probePromise;
 probePromise=(async()=>{
  let agentReachable=false,webhook='unverified',agentStatus='unverified',webhookStatus='unverified';
  const status=e=>e instanceof BridgeError?({'Preview authorization unavailable.':'authorization_unavailable','Preview connection unavailable.':'connection_unavailable','Preview connection is protected or unavailable.':'protected_or_unavailable','Invalid preview response.':'invalid_response'})[e.message]||'unverified':'unverified';
  try{
   const result=await relay('/api/jobs?op=probe',JSON.stringify({kioskId:'00000000-0000-0000-0000-000000000000',machineSecret:'A'.repeat(43)}),getToken,fetchImpl);
   agentReachable=result.status===401&&result.data.error==='Printer is not paired.';
   agentStatus=agentReachable?'connected':'unexpected_response';
  }catch(e){agentStatus=status(e);}
  try{
   // A fabricated order and invalid signature cannot create, capture or print a payment.
   const body=JSON.stringify({event:'order.paid',payload:{order:{entity:{id:'order_pnpdiagnostic',receipt:'00000000-0000-0000-0000-000000000000'}}}});
   const result=await relay('/api/payment-webhook',body,getToken,fetchImpl,{'x-razorpay-signature':'0'.repeat(64)});
   if(result.status===503&&result.data.error==='Webhook not configured.')webhook='configuration_pending';
   if(result.status===401&&result.data.error==='Invalid webhook signature.')webhook='signature_check_ready';
   webhookStatus=webhook==='unverified'?'unexpected_response':'connected';
  }catch(e){webhookStatus=status(e);}
  const data={pilot:true,agentReachable,webhook,agentStatus,webhookStatus};probeCache={until:Date.now()+60000,data};return data;
 })();
 try{return await probePromise;}finally{probePromise=null;}
}
export async function agentBridge(request,{getToken,fetchImpl=fetch,environment=process.env.VERCEL_ENV}){
 try{
  const url=access(request,environment);
  if(request.method==='GET'){
   if(url.searchParams.getAll('check').length!==1||url.searchParams.get('check')!=='1')return error(405,'POST required.');
   limit('health:'+source(request),10);
   return response(await health(getToken,fetchImpl));
  }
  if(request.method!=='POST')return error(405,'POST required.');
  if(url.searchParams.size!==1||!OPS.has(url.searchParams.get('op')))return error(404,'Machine operation unavailable.');
  if(request.headers.has('origin'))return error(403,'Machine client required.');
  if(!jsonType(request.headers.get('content-type')))return error(415,'Send JSON.');
  const op=url.searchParams.get('op'),raw=await readBounded(request,32768),payload=agentPayload(op,parseJSON(raw));
  limit('agent:'+source(request),240);limit('machine:'+payload.kioskId,150);
  const result=await relay('/api/jobs?op='+op,JSON.stringify(payload),getToken,fetchImpl);
  if(result.status>=400)return error(result.status, result.status===401?'Printer is not paired.':'Preview rejected the machine request.');
  return response(result.data,result.status);
 }catch(e){return error(e instanceof BridgeError?e.status:503,e instanceof BridgeError?e.message:'Test gateway unavailable.');}
}
export async function webhookBridge(request,{getToken,fetchImpl=fetch,environment=process.env.VERCEL_ENV}){
 try{
  const url=access(request,environment);
  if(request.method!=='POST'||url.searchParams.size!==0)return error(405,'POST required.');
  if(!jsonType(request.headers.get('content-type')))return error(415,'Send JSON.');
  const sig=request.headers.get('x-razorpay-signature');
  if(!signature(sig))return error(401,'Missing signature.');
  const raw=await readBounded(request,262144);webhookPayload(raw);limit('hook:'+source(request),120);
  // Do not re-serialize the signed webhook. Only the Preview verifies HMAC and captured payment.
  const result=await relay('/api/payment-webhook',raw,getToken,fetchImpl,{'x-razorpay-signature':sig});
  if(result.status>=400)return error(result.status,result.status===401?'Invalid webhook signature.':'Test webhook not accepted.');
  return response({received:true,accepted:result.data.accepted===true},result.status);
 }catch(e){return error(e instanceof BridgeError?e.status:503,e instanceof BridgeError?e.message:'Test webhook unavailable.');}
}

