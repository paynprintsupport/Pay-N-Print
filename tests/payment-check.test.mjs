import test from 'node:test';
import assert from 'node:assert/strict';
import {checkForRelease,requireCheck} from '../server/payment-check.mjs';
import {available} from '../server/inbox.mjs';
const row={mode:'razorpay-test',state:'queued',external:'order_test1',payment:'pay_test1',amount:400,
  id:'a'.repeat(32),owner:'tester',hash:'fixture',expires:Date.now()+600000,
  stationConsent:true,stationReady:true,pages:1,copies:2,sides:'double',paper:'A4'};
const good={id:row.payment,order_id:row.external,amount:400,currency:'INR',status:'captured',captured:true,amount_refunded:0};

test('a provider lookup is bound to one quote, document, owner and capture for 30 seconds',async()=>{
  const proof=await checkForRelease(null,row,{client:{fetchPayment:async id=>{assert.equal(id,row.payment);return good}}});
  requireCheck({...row},proof);
  for(const key of ['owner','id','hash','sides','copies','external','payment','amount','expires'])
    assert.throws(()=>requireCheck({...row,[key]:'different'},proof));
  assert.throws(()=>requireCheck(row,proof,false,proof.at+30001));
  assert.throws(()=>requireCheck({...row,paymentHold:true},proof));
  assert.throws(()=>requireCheck(row,null));
  assert.equal(available({...row,paymentHold:true},'s',row.mode,Date.now()),false);
});
test('provider downtime and unconfigured clients cannot release a job',async()=>{
  await assert.rejects(checkForRelease(null,row,null));
  await assert.rejects(checkForRelease(null,row,{client:{fetchPayment:async()=>{throw Error('unavailable')}}}),/unavailable/);
  await assert.rejects(checkForRelease(null,{...row,mode:'live'},{}));
});
test('changed capture and refund place a hold and revoke station access',async()=>{
  for(const change of [{amount_refunded:1},{amount:1},{id:'pay_unknown'},{order_id:'order_other'},
     {status:'failed'},{captured:false},{currency:'USD'}]){
    let patch;
    const db={collection:()=>({doc:()=>row.id}),runTransaction:fn=>fn({
      get:async()=>({data:()=>row}),update:(ref,body)=>{assert.equal(ref,row.id);patch=body}
    })};
    await assert.rejects(checkForRelease(db,row,{client:{fetchPayment:async()=>({...good,...change})}}),/payment/);
    assert.ok(patch.paymentHold);
    assert.equal(patch.stationReady,false);
    assert.equal(patch.stationSession,null);
    assert.equal(patch.stationUntil,0);
  }
});
