import {createHash,timingSafeEqual} from 'node:crypto';

const hash=x=>createHash('sha256').update(x).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const same=(a,b)=>hex(a)&&hex(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const b64=(data,n)=>typeof data==='string'&&data.length===4*Math.ceil(n/3)&&Buffer.from(data,'base64').length===n&&Buffer.from(data,'base64').toString('base64')===data;
const frameBytes=1811208+12+16;
const stationActions=['open','poll','ack','download','report','stop'];
const done=['cleared','unpaid','review','released','closed'];
export class ATMError extends Error{constructor(code){super('station');this.status=code}}
const requireOK=(v,code=400)=>{if(!v)throw new ATMError(code)};

export function atmService(store,deviceHash,clock=Date.now) {
 return async (b,device='')=>{
  const now=clock(),a=b.action;
  requireOK(hex(deviceHash),503);
  const pc=stationActions.includes(a);
  if(pc)requireOK(hex(device)&&same(hash(device),deviceHash),403);
  else requireOK(['claim','status','page','submit','leave'].includes(a)&&hex(b.client),403);
  requireOK(hex(b.gate));
  const id=hash(b.gate);
  const got=await store.read(id);
  if(a==='open'){
   requireOK(b64(b.publicKey,294)&&Number.isSafeInteger(b.until)&&b.until>now&&b.until<=now+360000);
   if(!got)await store.write(id,{phase:'open',publicKey:b.publicKey,until:b.until,created:now},null);
   else requireOK(got.data.phase==='open'&&got.data.publicKey===b.publicKey,409);
   return {ok:true};
  }
  requireOK(got,410);
  const r=got.data;
  const save=()=>store.write(id,r,got.etag);
  const purge=async()=>{try{await store.purge(id)}catch{/* Expiring objects are the fallback. */}};
  const finish=async(state)=>{const remove=['sent','file'].includes(r.phase);r.phase=state;r.view={state,mode:'live-upi'};delete r.order;delete r.publicKey;await save();if(remove)await purge();return {ok:true}};
  const visible=()=>{
   if(r.phase==='file')return {state:'ready',publicKey:r.publicKey,mode:'live-upi',deadline:r.until};
   if(r.phase==='linked')return {state:'waiting',mode:'live-upi'};
   if(r.view?.state==='payment'&&(r.view.deadline<=now||now-r.updated>28000))
    return {state:'payment',mode:'live-upi',sheets:r.order?.pages*r.order?.copies||0,paused:true};
   return r.view||{state:'creating',mode:'live-upi',sheets:r.order?.pages*r.order?.copies||0};
  };
  requireOK(now-r.created<2100000,410);
  if(!pc){
   if(a==='claim'&&r.phase==='open'){
    requireOK(r.until>now,410);
    r.clientHash=hash(b.client);r.phase='linked';r.until=now+300000;
    await save();return visible();
   }
   requireOK(same(r.clientHash,hash(b.client)),409);
   if(['linked','file'].includes(r.phase))requireOK(r.until>now,410);
   if(a==='status'||a==='claim')return visible();
   if(a==='leave'&&['linked','file'].includes(r.phase))return finish('released');
   if(a==='submit'&&r.order)return visible();
   requireOK(r.phase==='file',409);
   if(a==='page'){
    requireOK(Number.isInteger(b.i)&&b.i>=0&&b.i<5&&b64(b.data,frameBytes));
    await store.upload(id,b.i,Buffer.from(b.data,'base64'));
    return {ok:true};
   }
   requireOK(a==='submit'&&Number.isInteger(b.pages)&&b.pages>=1&&b.pages<=5&&
    Number.isInteger(b.copies)&&b.copies>=1&&b.copies<=3&&b.pages*b.copies<=6&&
    b.amount===200*b.pages*b.copies&&b64(b.wrapped,256));
   r.phase='sent';r.order={pages:b.pages,copies:b.copies,amount:b.amount,wrapped:b.wrapped};
   await save();return visible();
  }
  if(a==='poll')return {phase:r.phase,until:r.until,order:r.order};
  if(a==='ack'){
   if(r.phase==='linked'){requireOK(r.until>now,410);r.phase='file';await save()}
   return {ok:true};
  }
  if(a==='stop'){
   if(done.includes(r.phase))return {ok:true};
   return finish('closed');
  }
  if(a==='download'){
   requireOK(r.phase==='sent'&&r.order&&Number.isInteger(b.i)&&b.i>=0&&b.i<r.order.pages,409);
   const data=await store.download(id,b.i);
   requireOK(data?.length===frameBytes,409);
   return {data:data.toString('base64')};
  }
  if(a==='report'){
   if(done.includes(r.phase))return {ok:true};
   const v=b.view;
   requireOK(v&&r.order&&['creating','payment','progress','submitted','cleared','unpaid','review'].includes(v.state),409);
   if(done.includes(v.state))return finish(v.state);
   const first=r.phase==='sent';
   const view={state:v.state,mode:'live-upi',sheets:r.order.pages*r.order.copies};
   if(v.state==='payment'){
    if(!v.paused){
     requireOK(typeof v.checkout==='string'&&/^https:\/\/rzp\.io\/(?:[A-Za-z0-9_-]+\/)?[A-Za-z0-9_-]{1,128}$/.test(v.checkout));
     view.checkout=v.checkout;
    }
    requireOK(Number.isSafeInteger(v.deadline)&&/^[a-f0-9]{6}$/.test(v.suffix));
    view.paused=!!v.paused;view.deadline=v.deadline;view.suffix=v.suffix;
   }
   r.phase='processing';r.view=view;r.updated=now;delete r.publicKey;delete r.order.wrapped;
   await save();if(first)await purge();
   return {ok:true};
  }
  throw new ATMError(400);
 };
}
