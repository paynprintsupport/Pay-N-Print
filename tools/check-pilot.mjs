// Disposable emulator only. No deployment or third-party payment calls.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes,createHmac} from 'node:crypto';
import {initializeApp,deleteApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,GoogleAuthProvider,signInWithCredential} from 'firebase/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {getApp} from 'firebase-admin/app';
import handler from '../api/pilot.js';
import {eventFixture} from '../tests/helpers-events.mjs';
import {orders} from '../server/orders.mjs';
import {DEMO_PROJECT} from '../server/config.mjs';
const env=process.env;
assert.equal(env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
assert.equal(env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
assert.equal(env.GCLOUD_PROJECT,DEMO_PROJECT);
Object.assign(env,{PNP_PILOT_MODE:'emulator',PNP_LOCAL:'1',PNP_STATION_TOKEN:randomBytes(32).toString('hex'),PNP_AGENT_TOKEN:randomBytes(32).toString('hex')});
const origin='http://127.0.0.1:5199';
const server=createServer(handler);
await new Promise(resolve=>server.listen(5199,'127.0.0.1',resolve));
const app=initializeApp({projectId:DEMO_PROJECT,apiKey:'demo-only'});
const auth=getAuth(app);
connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
const login=async name=>{
  const data={sub:name,email:name+'@example.test',email_verified:true};
  const user=await signInWithCredential(auth,GoogleAuthProvider.credential(JSON.stringify(data)));
  return user.user.getIdToken();
};
let id=randomBytes(16).toString('hex');
const request=async(token,action,extra={},expected=200)=>{
  const headers={'Content-Type':'application/json'};
  if(token==='station')headers['x-pnp-station']=env.PNP_STATION_TOKEN;
  else if(token==='agent')headers['x-pnp-agent']=env.PNP_AGENT_TOKEN;
  else if(token)headers.Authorization='Bearer '+token;
  const r=await fetch(origin+'/api/pilot',{method:'POST',headers,body:JSON.stringify({id,action,...extra})});
  const data=await r.json();
  assert.equal(r.status,expected,action+' '+(data.error||'unexpected success'));
  return data;
};
try{
  const buyer=await login('customer'),stranger=await login('other'),staff=await login('desk');
  const pdf=readFileSync('public/test-page-A4.pdf').toString('base64');
  const body={pdf,consent:true,pages:999,copies:2,paper:'A4',sides:'double',amount:1,state:'paid'};
  await request(null,'list',{},401);
  await request(buyer,'create',{...body,consent:false},400);
  await request(buyer,'create',{...body,pdf:'junk'},400);
  const row=await request(buyer,'create',body);
  assert.equal(row.amount,400);assert.equal(row.pages,1);assert.equal(row.state,'pending');
  assert.equal(row.owner,undefined);assert.equal(row.pdf,undefined);
  assert.equal((await request(buyer,'create',body)).id,id);
  await request(buyer,'create',{...body,copies:4},409);
  assert.equal((await request(stranger,'list')).rows.length,0);
  await request(stranger,'pay',{},404);
  await request(staff,'release',{},409);
  await request('agent','simulate',{},409);
  await request(buyer,'release',{},403);
  await request(buyer,'simulate',{},403);
  await request(buyer,'checkout',{},403);
  await request(buyer,'pay');
  await Promise.all([request(staff,'release'),request(staff,'release')]);
  assert.equal((await request('agent','next')).id,id);
  const db=getFirestore(getApp('print-pilot'));
  const file=db.doc('pilotFiles/'+id);
  assert.equal((await file.get()).exists,true);
  const url='http://127.0.0.1:8080/v1/projects/'+DEMO_PROJECT+'/databases/(default)/documents/';
  for(const col of ['pilotFiles','pilotOrders']){
    const raw=await fetch(url+col+'/'+id,{headers:{Authorization:'Bearer '+buyer}});
    assert.equal(raw.status,403);
  }
  const {promisify}=await import('node:util');
  const {execFile}=await import('node:child_process');
  const device=await promisify(execFile)(process.execPath,['agent/dry-run.mjs'],{env:{...env,PNP_PILOT_ORIGIN:origin}});
  assert.match(device.stdout,/SIMULATED/);
  assert.equal((await file.get()).exists,false);
  assert.equal((await request('agent','next')).id,null);
  assert.equal((await request('agent','simulate')).history.length,4);
  assert.equal((await request(staff,'collect')).history.length,5);
  assert.equal((await request(buyer,'list')).rows[0].state,'collected');
  console.log('PASS Auth, Firestore isolation, server pricing, idempotency, duplicate release, agent, file removal and collection');
  id=randomBytes(16).toString('hex');
  await request(buyer,'create',body);
  await request(buyer,'cancel');
  assert.equal((await db.doc('pilotFiles/'+id).get()).exists,false);
  await request(buyer,'pay',{},409);
  const one={session:randomBytes(16).toString('hex')},two={session:randomBytes(16).toString('hex')};
  id=randomBytes(16).toString('hex');
  await request(buyer,'create',{...body,stationConsent:true,paper:'Legal'},400);
  await request(buyer,'create',{...body,stationConsent:true});
  await request(buyer,'create',body,409);
  await request(buyer,'pay');
  assert.equal((await request('station','stationNext',one)).job,null);
  await request(staff,'release');
  await request(buyer,'stationNext',one,403);
  await request('agent','stationNext',one,403);
  assert.equal((await request('agent','next')).id,null);
  await request('agent','simulate',{},403);
  const a=await Promise.all([request('station','stationNext',one),request('station','stationNext',two)]);
  assert.equal(a.filter(r=>r.job).length,1);
  const first=a[0].job?one:two,other=first===one?two:one;
  const received=(await request('station','stationNext',first)).job;
  assert.equal(received.id,id);assert.equal(received.pdf,pdf);
  assert.equal(received.owner,undefined);
  assert.equal((await request(buyer,'list')).rows[0].stationSession,undefined);
  await request('station','stationDone',other,409);
  await db.doc('pilotOrders/'+id).update({stationUntil:Date.now()-1});
  assert.equal((await request('station','stationNext',other)).job.id,id);
  await request('station','stationDone',first,409);
  assert.equal((await request('station','stationDone',other)).state,'simulated');
  assert.equal((await db.doc('pilotFiles/'+id).get()).exists,false);
  assert.equal((await request('station','stationDone',other)).state,'simulated');
  await request(staff,'collect');
  assert.equal((await request('station','stationDone',other)).state,'collected');
  console.log('PASS station consent, staff release, competing devices, expiry, duplicate finish, PDF removal');
  const customer={role:'customer',uid:'buyer'};
  const secret=randomBytes(16).toString('hex');
  const payment={id:'pay_test1',amount:400,status:'captured',currency:'INR',captured:true,order_id:'order_test1',amount_refunded:0};
  let issued=0;
  const run=orders(db,{mode:'razorpay-test'},{key:'rzp_test_fixture',secret,client:{
    createOrder:async(amount,receipt)=>{issued++;return {id:'order_test1',amount,receipt,currency:'INR'}},
    fetchPayment:async()=>payment,fetchPayments:async()=>({items:[payment]})
  }});
  id=randomBytes(16).toString('hex');
  const act=(action,args={})=>run(customer,{action,id,...args});
  await act('create',body);
  await assert.rejects(act('pay'),/forbidden/);
  await act('checkout');await act('checkout');assert.equal(issued,1);
  const proof={razorpay_payment_id:payment.id,razorpay_order_id:payment.order_id,
    razorpay_signature:createHmac('sha256',secret).update(payment.order_id+'|'+payment.id).digest('hex')};
  await assert.rejects(act('verify',{...proof,razorpay_signature:'invalid'}),/payment/);
  payment.amount=5;await assert.rejects(act('verify',proof),/payment/);
  payment.amount=400;
  const paid=await act('verify',proof);
  assert.equal(paid.state,'paid');assert.equal((await act('reconcile')).history.length,2);
  console.log('PASS cancellation, simulated Razorpay provider, mismatched amounts and duplicate callback prevention');
  // Simulate closing Checkout before it calls the browser. Exercise real
  // Firestore queries and transactions with no connections to a merchant.
  let reads=0;
  const events=eventFixture(()=>({db,client}));
  const captured=events.payment;
  const client={
    createOrder:async(amount,receipt)=>({id:captured.order_id,amount,receipt,currency:'INR'}),
    fetchPayment:async pid=>{assert.equal(pid,captured.id);reads++;return {...captured}}
  };
  const gateway=orders(db,{mode:'razorpay-test'},{key:'rzp_test_fixture',secret,client});
  const desk={role:'staff',uid:'desk'};
  id=randomBytes(16).toString('hex');
  const requestTest=(action,actor=customer,data={})=>gateway(actor,{id,action,...data});
  const stored=async()=>(await db.doc('pilotOrders/'+id).get()).data();
  const notify=(name,tag='evt_initial')=>events.send(events.body(name),{'x-razorpay-event-id':tag});
  await requestTest('create',customer,body);
  await requestTest('checkout');
  assert.equal(await notify('payment.authorized'),204);
  assert.equal((await stored()).state,'pending');
  assert.deepEqual(await Promise.all([notify('payment.captured'),notify('payment.captured'),
    notify('order.paid','evt_order')]),[204,204,204]);
  assert.equal((await stored()).state,'paid');
  assert.equal((await stored()).history.length,2);
  const count=reads;
  assert.ok(count>0);
  await requestTest('release',desk);
  assert.equal(await notify('order.paid','evt_replay'),204);
  assert.equal(await notify('payment.failed'),204);
  assert.equal(await events.send(events.body('payment.captured',{id:'pay_different'})),409);
  assert.equal((await stored()).state,'queued');
  assert.equal((await stored()).history.length,3);
  assert.equal(reads,count+1); // One fresh check at release. Webhook retries did not fetch again.
  await requestTest('simulate',{role:'agent'});
  await requestTest('collect',desk);
  assert.equal(await notify('payment.captured'),204);
  assert.equal((await stored()).state,'collected');
  // Race the checkout signature against a notification on a separate job.
  captured.id='pay_simultaneous';captured.order_id='order_simultaneous';
  id=randomBytes(16).toString('hex');
  await requestTest('create',customer,body);
  await requestTest('checkout');
  const signature=createHmac('sha256',secret).update(captured.order_id+'|'+captured.id).digest('hex');
  const [response,verified]=await Promise.all([notify('payment.captured'),requestTest('verify',customer,{
    razorpay_payment_id:captured.id,razorpay_order_id:captured.order_id,razorpay_signature:signature
  })]);
  assert.equal(response,204);assert.equal(verified.state,'paid');
  assert.equal((await stored()).history.length,2);
  assert.equal((await stored()).payment,captured.id);
  console.log('PASS dropped callback recovery, concurrent retries, late deliveries, staff release and callback race');
  // Payment fixtures only. No network request is made to the provider.
  const monitored=orders(db,{mode:'razorpay-test',station:true},{key:'rzp_test_fixture',secret,client});
  const buyerCall=(action,extra={})=>monitored(customer,{id,action,...extra});
  const operatorCall=action=>monitored(desk,{id,action});
  const stationCall=(action,session=one)=>monitored({role:'station'},{id,action,...session});
  id=randomBytes(16).toString('hex');
  captured.id='pay_station12';captured.order_id='order_station12';
  await buyerCall('create',{...body,stationConsent:true});
  await buyerCall('checkout');
  assert.equal(await notify('payment.captured'),204);
  captured.amount_refunded=100;
  await assert.rejects(operatorCall('release'),/payment/);
  assert.ok((await stored()).paymentHold);
  assert.equal((await stored()).state,'paid');
  assert.equal((await stationCall('stationNext')).job,null);
  await assert.rejects(buyerCall('recheck'),/forbidden/);
  await assert.rejects(operatorCall('recheck'),/payment/);
  captured.amount_refunded=0;
  assert.equal((await operatorCall('recheck')).paymentHold,false);
  await operatorCall('release');
  captured.amount_refunded=400;
  await assert.rejects(stationCall('stationNext'),/payment/);
  assert.equal((await stored()).stationReady,false);
  captured.amount_refunded=0;
  await operatorCall('recheck');
  assert.equal((await stationCall('stationNext')).job.id,id);
  captured.status='refunded';
  await assert.rejects(stationCall('stationDone'),/payment/);
  assert.equal((await stored()).stationSession,null);
  assert.equal((await db.doc('pilotFiles/'+id).get()).exists,true);
  captured.status='captured';
  await operatorCall('recheck');
  await assert.rejects(stationCall('stationDone'),/conflict/);
  assert.equal((await stationCall('stationNext',two)).job.id,id);
  assert.equal((await stationCall('stationDone',two)).state,'simulated');
  assert.equal((await db.doc('pilotFiles/'+id).get()).exists,false);
  assert.equal((await operatorCall('collect')).state,'collected');
  console.log('PASS held at release, download and finish, lease revoked, staff-only recovery, file deletion and collection');
}finally{
  server.closeAllConnections();server.close();await deleteApp(app);
}
