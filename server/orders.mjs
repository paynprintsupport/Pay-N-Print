import {checkForRelease, requireCheck} from './payment-check.mjs';
import {eligible,stationInbox} from './inbox.mjs';
import {createHash} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {advance,ensure,MAX_BYTES,newOrder,publicRow} from '../src/workflow.mjs';
import {validCheckoutSignature,matchesCapture,confirmCapture} from './razorpay.mjs';

export async function pdfInfo(encoded){
  ensure(typeof encoded==='string'&&encoded.length<=4*Math.ceil(MAX_BYTES/3),'pdf');
  const data=Buffer.from(encoded,'base64');
  ensure(data.length>0&&data.length<=MAX_BYTES&&data.toString('base64')===encoded&&data.subarray(0,5).toString()==='%PDF-','pdf');
  let count;
  try{
    const doc=await PDFDocument.load(data,{updateMetadata:false,throwOnInvalidObject:true});
    count=doc.getPageCount();
  }catch{ensure(false,'pdf')}
  ensure(count>0&&count<=100,'pdf');
  return {pages:count,hash:createHash('sha256').update(data).digest('hex')};
}

export function orders(db,settings,provider=null){
  const jobs=db.collection('pilotOrders'), files=db.collection('pilotFiles');
  const sandbox=settings.mode;
  const active=row=>row&&row.mode===sandbox&&row.expires>Date.now();
  async function handle(user,input){
    const {action,id}=input;
    if(user.role==='station')return stationInbox(db,settings,input,pdfInfo,provider);
    const customer=user.role==='customer',staff=user.role==='staff',agent=user.role==='agent';
    if(action==='list'){
      ensure(staff||customer,'forbidden');
      const source=staff?jobs:jobs.where('owner','==',user.uid);
      const rows=(await source.orderBy('created','desc').limit(100).get()).docs
        .map(doc=>doc.data()).filter(active).map(publicRow);
      return {role:user.role,rows};
    }
    if(action==='next'){
      ensure(agent,'forbidden');
      const rows=await jobs.where('state','==','queued').orderBy('created').limit(100).get();
      const job=rows.docs.map(r=>r.data()).find(r=>active(r)&&!r.stationConsent&&!r.paymentHold);
      return {id:job?.id||null};
    }
    ensure(typeof id==='string'&&/^[a-f0-9]{32}$/.test(id));
    const job=jobs.doc(id), file=files.doc(id);
    async function read(t){
      const row=(await (t?t.get(job):job.get())).data();
      ensure(active(row)&&row.id===id&&(staff||agent||(customer&&row.owner===user.uid)),'missing');
      return row;
    }
    const change=fn=>db.runTransaction(async t=>{
      const row=await read(t);
      const next=await fn(row,t);
      if(next!==row)t.set(job,next);
      return next;
    });
    if(action==='create'){
      ensure(customer,'forbidden');
      ensure(input.consent===true,'consent');
      const {pages,hash}=await pdfInfo(input.pdf);
      const row={...newOrder({id,owner:user.uid,pages,copies:input.copies,paper:input.paper,sides:input.sides,mode:sandbox}),hash,stationConsent:input.stationConsent===true};
      if(row.stationConsent)ensure(settings.station&&eligible(row),'invalid');
      return db.runTransaction(async t=>{
        const prior=(await t.get(job)).data();
        if(prior){
          ensure(active(prior)&&!!prior.stationConsent===row.stationConsent&&['owner','hash','copies','paper','sides'].every(k=>prior[k]===row[k]),'conflict');
          return publicRow(prior);
        }
        const expireAt=new Date(row.expires);
        t.create(file,{pdf:input.pdf,expireAt});
        t.create(job,{...row,expireAt});
        return publicRow(row);
      });
    }
    if(action==='checkout'){
      ensure(customer&&provider&&sandbox==='razorpay-test','forbidden');
      let row=await change(current=>{
        ensure(current.state==='pending','conflict');
        if(current.external)return current;
        ensure(!current.reserved,'reconcile');
        return {...current,reserved:true};
      });
      if(!row.external){
        // Never create a second provider order on a timeout with uncertain outcome.
        const remote=await provider.client.createOrder(row.amount,id);
        ensure(/^order_[A-Za-z0-9]+$/.test(remote.id)&&remote.amount===row.amount&&remote.currency==='INR'&&remote.receipt===id,'reconcile');
        row=await change(current=>{
          ensure(current.reserved&&!current.external&&current.state==='pending','conflict');
          return {...current,external:remote.id,reserved:false};
        });
      }
      return {order_id:row.external,key:provider.key,amount:row.amount,currency:'INR'};
    }
    if(action==='verify'||action==='reconcile'){
      ensure(customer&&provider&&sandbox==='razorpay-test','forbidden');
      const row=await read();
      ensure(row.external,'reconcile');
      if(row.payment)return publicRow(row);
      ensure(row.state==='pending','conflict');
      let payment;
      if(action==='verify'){
        const {razorpay_payment_id:pid,razorpay_signature:sig,razorpay_order_id:oid}=input;
        ensure(oid===row.external&&typeof pid==='string'&&/^pay_[A-Za-z0-9]+$/.test(pid)&&validCheckoutSignature(provider.secret,row.external,pid,sig),'payment');
        payment=await provider.client.fetchPayment(pid);
        ensure(payment?.id===pid,'payment');
      }else{
        const result=await provider.client.fetchPayments(row.external);
        payment=result.items?.find(p=>matchesCapture(p,row.external,row.amount));
      }
      return publicRow(await change(current=>confirmCapture(current,row.external,payment)));
    }
    if(action==='recheck'){
      ensure(staff&&sandbox==='razorpay-test','forbidden');
      const before=await read();
      ensure(before.paymentHold && ['paid','queued'].includes(before.state),'conflict');
      const proof=await checkForRelease(db,before,provider);
      return publicRow(await change(row=>{
        ensure(row.paymentHold && row.state===before.state,'conflict');
        requireCheck(row,proof,true);
        const stationReady=row.state==='queued' && !!row.stationConsent;
        if(stationReady)ensure(settings.station&&eligible(row),'conflict');
        return {...row,paymentHold:false,stationReady,updated:Date.now()};
      }));
    }
    ensure(['pay','cancel','release','simulate','collect'].includes(action));
    let check=null;
    if(sandbox==='razorpay-test'&&(action==='release'||action==='simulate')){
      ensure(action==='release'?staff:agent,'forbidden');
      const row=await read();
      if(action==='simulate')ensure(!row.stationConsent,'forbidden');
      ensure(!row.paymentHold,'payment');
      if(advance(row,user,action)!==row)check=await checkForRelease(db,row,provider);
    }
    return publicRow(await change(async (row,t)=>{
      if(action==='simulate')ensure(!row.stationConsent,'forbidden');
      const next=advance(row,user,action);
      if(next===row)return row;
      if(action==='release'||action==='simulate')requireCheck(row,check);
      if(action==='release'&&row.stationConsent){
        ensure(settings.station&&eligible(row),'conflict');
        next.stationReady=true;
      }
      if(action==='simulate'){
        const payload=(await t.get(file)).data();
        const info=await pdfInfo(payload?.pdf);
        ensure(info.hash===row.hash&&info.pages===row.pages,'pdf');
      }
      if(action==='cancel'||action==='simulate')t.delete(file);
      return next;
    }));
  }
  return handle;
}
