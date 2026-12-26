import test from 'node:test';
import assert from 'node:assert/strict';
import {eventFixture} from './helpers-events.mjs';
import {confirmCapture} from '../server/razorpay.mjs';
import {newOrder,advance,publicRow} from '../src/workflow.mjs';

const row={...newOrder({id:'d'.repeat(32),owner:'u',pages:1,paper:'A4',copies:2,sides:'single',
  mode:'razorpay-test'}),external:'order_sample'};
test('webhook rejects production, demo mode, missing or reused secrets and live keys',async()=>{
  let calls=0;
  const {send,env}=eventFixture(()=>calls++);
  for(const settings of [{VERCEL_ENV:'production',PNP_LOCAL:'1'},{PNP_GATEWAY:'demo'},
    {PNP_RAZORPAY_TEST_WEBHOOK_SECRET:''},{PNP_PILOT_MODE:''}]){
    assert.equal(await send(undefined,{},settings),404);
  }
  assert.equal(await send(undefined,{},{RAZORPAY_KEY_ID:'rzp_live_example'}),503);
  assert.equal(await send(undefined,{},{PNP_RAZORPAY_TEST_WEBHOOK_SECRET:env.RAZORPAY_KEY_SECRET}),503);
  assert.equal(await send(undefined,{},{} ,'GET'),405);
  assert.equal(await send(undefined,{'content-type':'text/plain'}),415);
  assert.equal(calls,0);
});
test('raw bytes checked before JSON parsing or database access, unsupported events ignored',async()=>{
  let calls=0;
  const {body,sign,send}=eventFixture(()=>calls++);
  const valid=body();
  assert.equal(await send(valid.trim(),{'x-razorpay-signature':sign(valid)}),401);
  assert.equal(await send('{',{'x-razorpay-signature':'invalid'}),401);
  assert.equal(await send('{'),400);
  assert.equal(await send('x'.repeat(131073)),413);
  assert.equal(await send(valid,{'content-length':'131073'}),413);
  for(const name of ['payment.authorized','payment.failed','payment.refunded'])
    assert.equal(await send(body(name)),204);
  for(const p of [{amount_refunded:1},{currency:'USD'},{order_id:null},{id:'pay_../t'},{captured:false}])
    assert.equal(await send(body('payment.captured',p)),422);
  for(const o of [{id:'order_other'},{amount_due:1},{amount_paid:1},{status:'created'}])
    assert.equal(await send(body('order.paid',{},o)),422);
  assert.equal(calls,0);
});
test('only a unique, active test order with a matching captured provider payment can advance',async()=>{
  let records=[row],remote,fail=false,fetches=0;
  const {send,payment}=eventFixture(()=>({
    db:{collection:()=>({where:()=>({limit:()=>({get:async()=>({
      docs:records.map(r=>({id:r.id,data:()=>r}))
    })})})})},
    client:{fetchPayment:async()=>{fetches++;if(fail)throw Error('timeout');return remote}}
  }));
  for(const docs of [[],[row,row],[{...row,mode:'demo'}],[{...row,amount:1}],[{...row,payment:'pay_other'}]]){
    records=docs;assert.equal(await send(),409);
  }
  records=[{...row,expires:0}];assert.equal(await send(),204);
  assert.equal(fetches,0);
  records=[row];
  for(const patch of [{id:'pay_wrong'},{amount:10},{order_id:'order_different'},{currency:'USD'},
    {amount_refunded:1},{status:'authorized'},{captured:false}]){
    remote={...payment,...patch};assert.equal(await send(),422);
  }
  fail=true;assert.equal(await send(),503);
});
test('capture transaction retains one confirmation across later states and blocks conflicting changes',()=>{
  const {payment}=eventFixture();
  const paid=confirmCapture(row,row.external,payment);
  const queued=advance(paid,{role:'staff'},'release');
  const simulated=advance(queued,{role:'agent'},'simulate');
  const collected=advance(simulated,{role:'staff'},'collect');
  for(const current of [paid,queued,simulated,collected]){
    assert.equal(confirmCapture(current,row.external,payment),current);
    assert.equal(current.history.filter(s=>s.state==='paid').length,1);
    assert.throws(()=>confirmCapture(current,row.external,{...payment,id:'pay_other'}),/conflict/);
    assert.ok(!('payment' in publicRow(current)));
  }
  for(const change of [{amount:1},{mode:'demo'},{external:'order_other'},{expires:0},{state:'cancelled'}])
    assert.throws(()=>confirmCapture({...row,...change},row.external,payment));
});
