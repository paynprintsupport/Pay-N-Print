import {config} from './config.mjs';
import {confirmCapture, matchesCapture, validHmac} from './razorpay.mjs';
import {ensure, PilotError} from '../src/workflow.mjs';

const limit=128*1024;
async function readBody(request){
  const size=request.headers.get('content-length');
  ensure(!size||(/^\d+$/.test(size)&&Number(size)<=limit),'size');
  ensure(request.body,'invalid');
  let length=0;
  const chunks=[];
  for await(const chunk of request.body){
    length+=chunk.byteLength;
    ensure(length<=limit,'size');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,length);
}

function captureEvent(bytes){
  let event;
  try{event=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}
  catch{throw new PilotError('invalid')}
  ensure(event?.entity==='event'&&typeof event.event==='string');
  if(!['payment.captured','order.paid'].includes(event.event))return null;
  const payment=event.payload?.payment?.entity;
  ensure(payment?.entity==='payment'&&typeof payment.order_id==='string'&&
    /^order_[A-Za-z0-9]+$/.test(payment.order_id)&&Number.isSafeInteger(payment.amount)&&
    payment.amount>0&&matchesCapture(payment,payment.order_id,payment.amount),'payment');
  if(event.event==='order.paid'){
    const order=event.payload?.order?.entity;
    ensure(order?.entity==='order'&&order.id===payment.order_id&&order.status==='paid'&&
      order.amount===payment.amount&&order.amount_paid===payment.amount&&
      order.amount_due===0&&order.currency==='INR','payment');
  }
  return payment;
}

async function recover({db,client},event){
  // Only look up an external order previously bound by server-side checkout.
  const external=event.order_id;
  const docs=(await db.collection('pilotOrders').where('external','==',external).limit(2).get()).docs;
  ensure(docs.length===1,'conflict');
  const doc=docs[0], row=doc.data();
  ensure(row.id===doc.id&&row.mode==='razorpay-test'&&row.amount===event.amount,'conflict');
  if(row.expires<=Date.now()||row.payment===event.id)return;
  ensure(row.state==='pending'&&!row.payment,'conflict');
  // Read through the test account outside the transaction, even for signed events.
  const payment=await client.fetchPayment(event.id);
  ensure(payment?.id===event.id&&matchesCapture(payment,external,row.amount),'payment');
  await db.runTransaction(async tx=>{
    const current=(await tx.get(doc.ref)).data();
    ensure(current?.id===doc.id&&current?.owner===row.owner,'conflict');
    const next=confirmCapture(current,external,payment);
    if(next!==current)tx.set(doc.ref,next);
  });
}

// Inject the services for isolated tests. Never accept settings from the request.
export async function receiveEvent(request,env,connect){
  const reply=status=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
  try{
    const secret=env.PNP_RAZORPAY_TEST_WEBHOOK_SECRET;
    if(!secret||env.PNP_GATEWAY!=='razorpay-test')return reply(404);
    const settings=config(env);
    if(settings?.mode!=='razorpay-test')return reply(404);
    ensure(secret.trim().length>=16&&secret!==env.RAZORPAY_KEY_SECRET,'unconfigured');
    if(request.method!=='POST')return reply(405);
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return reply(415);
    const bytes=await readBody(request);
    if(!validHmac(secret,bytes,request.headers.get('x-razorpay-signature')))return reply(401);
    const event=captureEvent(bytes);
    if(event)await recover(connect(settings),event);
    return reply(204);
  }catch(e){
    const statuses={invalid:400,size:413,conflict:409,payment:422};
    return reply(e instanceof PilotError?statuses[e.message]||503:503);
  }
}
