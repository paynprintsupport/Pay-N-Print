import {timingSafeEqual} from 'node:crypto';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import {config,identity} from '../server/config.mjs';
import {database,gateway} from '../server/services.mjs';
import {orders} from '../server/orders.mjs';
import {ensure,PilotError} from '../src/workflow.mjs';

async function actor(auth,action,headers,settings){
  if(action==='stationNext'||action==='stationDone'){
    const a=Buffer.from(process.env.PNP_STATION_TOKEN||''),b=Buffer.from(headers['x-pnp-station']||'');
    ensure(settings.station&&a.length>=32&&a.length===b.length&&timingSafeEqual(a,b),'forbidden');
    return {role:'station'};
  }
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
