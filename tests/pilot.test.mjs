import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {config,identity} from '../server/config.mjs';
import {advance,newOrder,publicRow,MAX_BYTES} from '../src/workflow.mjs';
import {createRazorpayClient,matchesCapture} from '../server/razorpay.mjs';
import {pdfInfo} from '../server/orders.mjs';
import api from '../api/pilot.js';

const input={id:'a'.repeat(32),owner:'caseA',mode:'demo',pages:5,copies:2,paper:'A4',sides:'double'};
const buyer={uid:'caseA',role:'customer'},staff={uid:'desk',role:'staff'},device={uid:'device',role:'agent'};
const order=newOrder(input);
test('disabled by default, including production even with pilot settings',async()=>{
  assert.equal(config({}),null);
  for(const mode of ['emulator','firebase']){
    assert.equal(config({VERCEL:'1',VERCEL_ENV:'production',PNP_LOCAL:'1',PNP_PILOT_MODE:mode}),null);
  }
  assert.throws(()=>config({PNP_LOCAL:'1',PNP_PILOT_MODE:'emulator'}));
  assert.throws(()=>config({VERCEL:'1',VERCEL_ENV:'preview',PNP_PILOT_MODE:'firebase',FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099'}));
  if(!process.env.PNP_PILOT_MODE){
    const res={setHeader(){},end(body){this.body=JSON.parse(body)}};
    await api({method:'GET'},res);
    assert.equal(res.statusCode,404);
    assert.deepEqual(res.body,{error:'disabled'});
  }
});
test('verified and allowlisted Google identities only',()=>{
  const a={uid:'caseA',firebase:{sign_in_provider:'google.com'},email_verified:true};
  assert.throws(()=>identity(a,{},{}));
  const env={PNP_STAFF_UIDS:'desk',PNP_TESTER_UIDS:'caseA'};
  assert.deepEqual(identity(a,{},env),buyer);
  assert.deepEqual(identity({...a,uid:'desk'}, {},env),staff);
  for(const bad of [{email_verified:false},{firebase:{sign_in_provider:'password'}},{uid:'desk2'}])
    assert.throws(()=>identity({...a,...bad},{},env),/forbidden/);
});
test('PDF header, actual number of pages, and size limit',async()=>{
  const sample=readFileSync('public/test-page-A4.pdf');
  assert.equal((await pdfInfo(sample.toString('base64'))).pages,1);
  for(const bad of [null,'',Buffer.from('txt').toString('base64'),Buffer.alloc(MAX_BYTES+1).toString('base64')])
    await assert.rejects(pdfInfo(bad),/pdf/);
});
test('sample is ₹20 and six sheets with bounded quantities',()=>{
  assert.equal(order.amount,2000);assert.equal(order.sheets,6);
  for(const bad of [{pages:101},{copies:21},{copies:0},{paper:'A3'},{mode:'live'}])
    assert.throws(()=>newOrder({...input,...bad}));
});
test('orders require payment, staff release and agent simulation before collection',()=>{
  assert.throws(()=>advance(order,staff,'release'),/conflict/);
  assert.throws(()=>advance(order,{...buyer,uid:'caseB'},'pay'),/forbidden/);
  assert.throws(()=>advance(order,buyer,'pay',order.expires),/expired/);
  const paid=advance(order,buyer,'pay');
  assert.throws(()=>advance(paid,buyer,'release'),/forbidden/);
  assert.throws(()=>advance(paid,buyer,'cancel'),/conflict/);
  const queued=advance(paid,staff,'release');
  assert.throws(()=>advance(queued,staff,'simulate'),/forbidden/);
  assert.throws(()=>advance(queued,staff,'collect'),/conflict/);
  const done=advance(queued,device,'simulate');
  assert.equal(advance(done,device,'simulate'),done);
  assert.equal(advance(done,staff,'collect').history.length,5);
});
test('private identifiers and provider details stay server-side',()=>{
  const safe=publicRow({...order,hash:'digest',external:'provider',payment:'payment',reserved:true});
  for(const k of ['owner','hash','external','payment','reserved'])assert.equal(k in safe,false);
});
test('Razorpay test orders cannot accept demo payment or live keys',()=>{
  const r=newOrder({...input,mode:'razorpay-test'});
  assert.throws(()=>advance(r,buyer,'pay'),/forbidden/);
  assert.throws(()=>createRazorpayClient('live-not-supported','x'));
  const p={id:'pay_A',order_id:'order_B',amount:2000,currency:'INR',captured:true,status:'captured',amount_refunded:0};
  assert.ok(matchesCapture(p,'order_B',2000));
  for(const bad of [{order_id:'order_C'},{amount:20},{currency:'USD'},{captured:false},{amount_refunded:12},{status:'authorized'}])
    assert.ok(!matchesCapture({...p,...bad},'order_B',2000));
});
