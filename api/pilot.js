import {timingSafeEqual} from 'node:crypto';
import {initializeApp,cert,getApps} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import {config,identity} from '../server/config.mjs';
import {createRazorpayClient} from '../server/razorpay.mjs';
import {orders} from '../server/orders.mjs';
import {ensure,PilotError} from '../src/workflow.mjs';

function database(settings){
  const {projectId,emulator}=settings;
  const existing=getApps().find(a=>a.name==='print-pilot');
  if(existing)return existing;
  if(emulator)return initializeApp({projectId},'print-pilot');
  const service=JSON.parse(process.env.PNP_ADMIN_JSON);
  ensure(service.project_id===projectId,'unconfigured');
  return initializeApp({projectId,credential:cert(service)},'print-pilot');
}
function gateway(mode){
  if(mode!=='razorpay-test')return null;
  const key=process.env.RAZORPAY_KEY_ID,secret=process.env.RAZORPAY_KEY_SECRET;
  return {key,secret,client:createRazorpayClient(key,secret)};
}
async function actor(auth,action,headers,settings){
  if(action==='next'||action==='simulate'){
    const a=Buffer.from(process.env.PNP_AGENT_TOKEN||''),b=Buffer.from(headers['x-pnp-agent']||'');
    ensure(a.length>=32&&a.length===b.length&&timingSafeEqual(a,b),'forbidden');
    return {role:'agent',uid:'pilot-device'};
  }
  const match=/^Bearer (\S+)$/i.exec(headers.authorization||'');
  ensure(match,'signin');
  const token=await auth.verifyIdToken(match[1],!settings.emulator).catch(()=>null);
  ensure(token,'signin');
  return identity(token,settings);
}
async function bodyOf(req){
  ensure(/^application\/json(?:;|$)/i.test(req.headers['content-type']||''),'invalid');
  ensure(Number(req.headers['content-length']||0)<=710000,'pdf');
  if(req.body&&typeof req.body==='object'&&!Buffer.isBuffer(req.body))return req.body;
  let data=req.body||'';
  if(!data)for await(const chunk of req){
    data+=chunk;
    ensure(data.length<=710000,'pdf');
  }
  try{return JSON.parse(data)}catch{throw new PilotError('invalid')}
}
export default async function handler(req,res){
  const send=(status,data)=>{
    res.statusCode=status;
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.end(JSON.stringify(data));
  };
  try{
    const settings=config();
    if(!settings)return send(404,{error:'disabled'});
    if(req.method==='GET')return send(200,settings);
    if(req.method!=='POST')return send(405,{error:'method'});
    const body=await bodyOf(req);
    ensure(body&&typeof body.action==='string');
    const app=database(settings);
    const user=await actor(getAuth(app),body.action,req.headers,settings);
    const run=orders(getFirestore(app),settings,gateway(settings.mode));
    return send(200,await run(user,body));
  }catch(e){
    const code=e instanceof PilotError?e.message:'unavailable';
    const statuses={unavailable:503,unconfigured:503,signin:401,forbidden:403,missing:404,conflict:409,reconcile:409};
    return send(statuses[code]||400,{error:code});
  }
}
