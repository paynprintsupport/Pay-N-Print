import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {lineQuote} from '../src/pricing.mjs';

const derive = promisify(scrypt);
const idPattern = /^[A-F0-9]{12}$/;
const hash = value => createHash('sha256').update(value).digest('hex');
const fresh = n => randomBytes(n).toString('hex').toUpperCase();
const maxAge = 8*3600*1000;
const fail = (error, status=400) => { throw new ShopError(error,status); };
export class ShopError extends Error {
  constructor(name,status){ super(name); this.status=status; }
}
async function password(value,salt) {
  if (typeof value!=='string'||value.trim().length<10||value.length>128) fail('password');
  return derive(value,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024});
}
const visible = record => ({
  id:record.id, name:record.name, jobs:record.jobs, revision:record.revision,
});
const ticket = (shop, secret, now) => {
  shop.sessions = [...shop.sessions.filter(s=>s.until>now).slice(-7),{key:hash(secret),until:now+maxAge}];
  return shop.id+'.'+secret;
};
const transitions = {
  waiting:['printing','cancelled'],printing:['ready','cancelled'],ready:['collected'],collected:[],cancelled:[],
};
const checkID = value => typeof value==='string' && idPattern.test(value);

// Each shop has one independent, private record. No list or cross-shop read.
export function shopService(store, clock=Date.now) {
  return async (body, cookie='')=>{
    const now=clock();
    const {action} = body;
    if(action==='register'){
      const name=typeof body.name==='string'?body.name.trim().normalize('NFC'):'';
      if (!name || name.length>60 || /[\x00-\x1f\x7f<>]/.test(name) || body.agree!==true)fail('details');
      const salt=fresh(16), id=fresh(6);
      const verifier=(await password(body.password,salt)).toString('hex');
      const shop={id,name,salt,verifier,sessions:[],jobs:[],revision:1,fails:0,locked:0,created:now};
      const session=ticket(shop,fresh(32),now);
      await store.write(shop);
      return {data:visible(shop),session};
    }
    if(action==='login'){
      const id=typeof body.id==='string'?body.id.trim().toUpperCase():'';
      if(!checkID(id))fail('login',401);
      const found=await store.read(id);
      const shop=found?.record;
      if(shop?.locked>now)fail('wait',429);
      const value=await password(body.password,shop?.salt||fresh(16));
      if(!shop || shop.id!==id)fail('login',401);
      if(!timingSafeEqual(Buffer.from(shop.verifier,'hex'),value)){
        shop.fails=(shop.fails||0)+1;
        if(shop.fails>=5){shop.locked=now+60000;shop.fails=0;}
        await store.write(shop,found.tag);
        fail('login',401);
      }
      shop.fails=0;
      shop.locked=0;
      const session=ticket(shop,fresh(32),now);
      await store.write(shop,found.tag);
      return {data:visible(shop),session};
    }
    const [id,secret,extra]=cookie.split('.');
    if(!checkID(id)||!secret||!/^[A-F0-9]{64}$/.test(secret)||extra!==undefined)fail('expired',401);
    const found=await store.read(id);
    const shop=found?.record;
    const digest=hash(secret);
    if(!shop || shop.id!==id || !shop.sessions.some(s=>s.until>now&&s.key===digest))fail('expired',401);
    if(body.id!==undefined&&body.id!==id)fail('changed',409);
    if(action==='list')return {data:visible(shop)};
    if(body.id!==id)fail('changed',409);
    if(action==='logout'){
      shop.sessions=shop.sessions.filter(s=>s.key!==digest&&s.until>now);
      await store.write(shop,found.tag);
      return {data:{},session:''};
    }
    if(body.revision!==shop.revision)fail('changed',409);
    if(action==='add'){
      const {pages,copies,sides}=body;
      let q;
      try {q=lineQuote(pages,copies,'A4',sides);}catch{fail('details');}
      const ref=body.ref||'PN-'+fresh(6);
      if(typeof ref!=='string'||!/^PN-[A-F0-9]{12}$/.test(ref))fail('details');
      if(shop.jobs.some(job=>job.ref===ref))fail('duplicate',409);
      // Retain all active jobs. Only older closed entries rotate out.
      if(shop.jobs.length>=500){
        const i=shop.jobs.findLastIndex(j=>!transitions[j.status].length);
        if(i<0)fail('full',409);
        shop.jobs.splice(i,1);
      }
      shop.jobs.unshift({ref,pages,copies,sides,sheets:q.sheets,amount:q.amount,created:now,updated:now,status:'waiting'});
    }else if(action==='move'){
      const job=shop.jobs.find(j=>j.ref===body.ref);
      if(!job || !transitions[job.status]?.includes(body.next))fail('changed',409);
      job.status=body.next;
      job.updated=now;
    }else fail('details');
    shop.revision++;
    await store.write(shop,found.tag);
    return {data:visible(shop)};
  };
}
