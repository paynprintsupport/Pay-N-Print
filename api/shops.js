import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import {shopService,ShopError} from '../server/shop-service.mjs';

const prefix = process.env.VERCEL_ENV==='production'?'shops-v1':'test-shops-v1';
const location = id => prefix+'/'+id+'.json';
const scope={access:'private',storeId:'store_j9HtYo69kXqGK7Hl'};
const store={
  async read(id){
    const result=await get(location(id),{...scope,useCache:false});
    if(!result)return null;
    if(result.statusCode!==200 || !result.blob.etag)throw Error();
    return {record:await new Response(result.stream).json(),tag:result.blob.etag};
  },
  async write(record,tag){
    try{
      await put(location(record.id),JSON.stringify(record),{...scope,contentType:'application/json',
        addRandomSuffix:false,...(tag?{ifMatch:tag}:{allowOverwrite:false})});
    }catch(e){
      if(e instanceof BlobPreconditionFailedError)throw new ShopError('changed',409);
      throw e;
    }
  },
};
const service=shopService(store);
const limits=new Map();
function limited(key,cap) {
  const now=Date.now();
  let bucket=limits.get(key);
  if(!bucket || now>bucket.end){
    if(limits.size>3000)limits.clear();
    bucket={end:now+60000,count:0};
    limits.set(key,bucket);
  }
  return ++bucket.count>cap;
}

export default async function handler(req,res) {
  const reply=(code,data)=>{
    res.statusCode=code;
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.end(JSON.stringify(data));
  };
  try {
    if(req.method==='GET'){
      // Read only a reserved non-account path to check the connection.
      await store.read('connection-check');
      return reply(200,{shops:'ready'});
    }
    if(req.method!=='POST')return reply(405,{error:'method'});
    if(!req.headers.host||req.headers.origin!=='https://'+req.headers.host||
        req.headers['x-pnp-shop']!=='1'||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reply(403,{error:'origin'});
    if(+req.headers['content-length']>4096)return reply(413,{error:'details'});
    let body=req.body;
    if(body==null){
      let input='';
      for await(const chunk of req){input+=chunk;if(input.length>4096)return reply(413,{error:'details'});}
      body=input;
    }
    if(typeof body==='string'||Buffer.isBuffer(body))body=JSON.parse(String(body));
    if(!body||typeof body.action!=='string'||JSON.stringify(body).length>4096)return reply(400,{error:'details'});
    const ip=(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0];
    if(limited(ip,120)||(body.action==='register'&&limited('new-'+ip,5))||
      (body.action==='login'&&limited('auth-'+ip,20)))return reply(429,{error:'wait'});
    const cookie=(req.headers.cookie||'').match(/(?:^|;\s*)__Host-pnpShop=([A-F0-9.]+)(?:;|$)/)?.[1]||'';
    const {data,session}=await service(body,cookie);
    if(session!==undefined)res.setHeader('Set-Cookie','__Host-pnpShop='+session+
      '; Max-Age='+(session?28800:0)+'; Path=/; Secure; HttpOnly; SameSite=Strict');
    return reply(200,data);
  }catch(e){
    if(e instanceof ShopError)return reply(e.status,{error:e.message});
    if(e instanceof SyntaxError)return reply(400,{error:'details'});
    return reply(503,{error:'unavailable'});
  }
}
