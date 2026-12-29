import {store as shopStore} from '../server/shop-store.mjs';
import {stationControl} from '../server/atm-control.mjs';
import {get, put, del, BlobPreconditionFailedError} from '@vercel/blob';
import {atmService,ATMError} from '../server/atm-service.mjs';
const scope={storeId:'store_j9HtYo69kXqGK7Hl',access:'private'};
const folder=process.env.VERCEL_ENV==='production'?'atm-q12/':'test-atm-q12/';
const location=(id,i)=>folder+id+(i===undefined?'/gate.json':'/'+i+'.bin');
const opts={...scope,addRandomSuffix:false,ttlDays:1};
const store={
 async read(id){
  const result=await get(location(id),{...scope,useCache:false});
  if(!result)return null;
  if(result.statusCode!==200||!result.blob.etag)throw Error();
  return {data:await new Response(result.stream).json(),etag:result.blob.etag};
 },
 async write(id,data,etag){
  await put(location(id),JSON.stringify(data),{...opts,contentType:'application/json',...(etag?{ifMatch:etag}:{allowOverwrite:false})});
 },
 async upload(id,i,bytes){
  await put(location(id,i),bytes,{...opts,contentType:'application/octet-stream',allowOverwrite:false});
 },
 async download(id,i){
  const result=await get(location(id,i),{...scope,useCache:false});
  if(!result||result.statusCode!==200)throw new ATMError(409);
  return Buffer.from(await new Response(result.stream).arrayBuffer());
 },
 async purge(id){
  await del([0,1,2,3,4].map(i=>location(id,i)),{storeId:scope.storeId});
 }
};
const control=stationControl(shopStore);
const service=atmService(store,process.env.PNP_Q12_DEVICE_SHA256,Date.now,control);
const limits=new Map();
export default async function handler(req,res){
 const reply=(code,data)=>{
  res.statusCode=code;res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.end(JSON.stringify(data));
 };
 try{
  if(req.method==='GET'){
   const configured=/^[a-f0-9]{64}$/.test(process.env.PNP_Q12_DEVICE_SHA256||'');
   return reply(200,{version:'Q12',scanRequired:true,configured,...(configured?await control.snapshot(Date.now()):{state:'unknown'})});
  }
  if(req.method!=='POST')return reply(405,{});
  const device=req.headers['x-pnp-device']||'';
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||
    (!device&&(req.headers.origin!=='https://'+req.headers.host||req.headers['x-pnp-atm']!=='1'))||
    (device&&req.headers.origin))return reply(403,{});
  const ip=(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'other').split(',')[0];
  let slot=limits.get(ip);
  if(!slot||slot.end<=Date.now()){if(limits.size>2000)limits.clear();slot={end:Date.now()+60000,n:0};limits.set(ip,slot)}
  if(++slot.n>150)return reply(429,{});
  if(+req.headers['content-length']>2500000)return reply(413,{});
  let b=req.body;
  if(b==null){let data='';for await(const part of req){data+=part;if(data.length>2500000)return reply(413,{})}b=data}
  if(typeof b==='string'||Buffer.isBuffer(b))b=JSON.parse(String(b));
  if(!b||typeof b.action!=='string'||JSON.stringify(b).length>(b.action==='page'?2500000:5000))return reply(400,{});
  return reply(200,await service(b,device));
 }catch(e){
  return reply(e instanceof ATMError?e.status:e instanceof SyntaxError?400:e instanceof BlobPreconditionFailedError?409:503,{error:'unavailable'});
 }
}
