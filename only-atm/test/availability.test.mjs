import test from 'node:test';import assert from 'node:assert/strict';
import {publicAvailability,testPaymentConfigured} from '../availability.mjs';
const now=100000, e={ATM_FILE_MODE:'relay'},station={secretHash:'private-hash',heartbeat:now-1000,ready:true,relayReady:true,colour:true,relayJobs:[],current:'private-id'};
test('availability is fail-closed when unpaired, stale or converter unavailable and never leaks station data',()=>{
  let a=publicAvailability(undefined,e,now);assert.equal(a.state,'offline');assert.equal(a.uploadReady,false);
  a=publicAvailability({...station,heartbeat:now-45000},e,now);assert.equal(a.state,'offline');assert.equal(a.converterReady,false);
  a=publicAvailability({...station,relayReady:false},e,now);assert.equal(a.state,'converter');assert.equal(a.uploadReady,false);
  a=publicAvailability({...station,hold:'job-id'},e,now);assert.equal(a.state,'review');assert.equal(a.uploadReady,false);
  a=publicAvailability(station,e,now);assert.equal(a.state,'ready');assert.equal(a.uploadReady,true);assert.equal(a.colourReady,true);
  assert.equal(JSON.stringify(a).includes('private'),false);assert.equal(a.paymentTestConfigured,false);
});
test('pilot never enables live payment keys or incomplete test configuration',()=>{
  const keys={ATM_RAZORPAY_KEY_ID:'rzp_test_abc123',ATM_RAZORPAY_KEY_SECRET:'private',ATM_RAZORPAY_WEBHOOK_SECRET:'private'};
  assert.equal(testPaymentConfigured(keys),true);assert.equal(testPaymentConfigured({...keys,ATM_RAZORPAY_WEBHOOK_SECRET:''}),false);
  assert.equal(testPaymentConfigured({...keys,ATM_RAZORPAY_KEY_ID:'rzp_live_abc123'}),false);
  assert.equal(publicAvailability(station,{...e,...keys},now).paymentTestConfigured,true);
});

test('Razorpay test API probe reads one order and exposes no order details; live keys never call it',async()=>{
  const {razorpay}=await import('../gateway.mjs');let calls=0;
  const fetchImpl=async(url,options)=>{calls++;assert.equal(url,'https://api.razorpay.com/v1/orders?count=1');assert.equal(options.method,'GET');return {ok:true,json:async()=>({items:[{id:'private-test-order'}]})};};
  const gateway=razorpay({keyId:'rzp_test_abc',keySecret:'private',fetchImpl});
  assert.deepEqual(await gateway.checkTestConnection(),{verified:true});
  const live=razorpay({keyId:'rzp_live_abc',keySecret:'private',fetchImpl});
  await assert.rejects(live.checkTestConnection());assert.equal(calls,1);
});
