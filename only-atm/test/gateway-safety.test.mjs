import test from 'node:test';import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {razorpay} from '../gateway.mjs';import {parseWebhook} from '../webhook.mjs';
test('pilot adapter cannot open, read, or accept callbacks with live keys',async()=>{
  let calls=0;const gateway=razorpay({keyId:'rzp_live_example',keySecret:'test-only-placeholder',fetchImpl:async()=>{calls++;throw Error('must not call')}});
  assert.equal(gateway.configured,false);assert.equal(gateway.keyId,undefined);
  await assert.rejects(gateway.create(200,randomUUID()),/test credentials/);
  await assert.rejects(gateway.captured({gatewayId:'order_abcd',amountPaise:200}),/test credentials/);
  await assert.rejects(gateway.checkTestConnection(),/test credentials/);
  const body={razorpay_order_id:'order_abcd',razorpay_payment_id:'pay_abcd',razorpay_signature:createHmac('sha256','test-only-placeholder').update('order_abcd|pay_abcd').digest('hex')};
  assert.equal(gateway.verifyCallback({gatewayId:'order_abcd'},body),false);assert.equal(calls,0);
});
test('test adapter submits INR in paise and rejects invalid inputs without calling the gateway',async()=>{
  const receipt=randomUUID();let calls=0;
  const gateway=razorpay({keyId:'rzp_test_example',keySecret:'test-only-placeholder',fetchImpl:async(url,options)=>{calls++;assert.equal(url,'https://api.razorpay.com/v1/orders');assert.equal(options.method,'POST');assert.deepEqual(JSON.parse(options.body),{amount:200,currency:'INR',receipt});return {ok:true,json:async()=>({id:'order_abcd',amount:200,currency:'INR'})}}});
  for(const n of [0,NaN,1.5,-200])await assert.rejects(gateway.create(n,receipt),/Invalid test order/);
  assert.equal(calls,0);assert.equal(await gateway.create(200,receipt),'order_abcd');assert.equal(calls,1);
});
test('malformed or refunded gateway response never authorizes a print',async()=>{
  const order={gatewayId:'order_abcd',amountPaise:200};let response={items:null};
  const gateway=razorpay({keyId:'rzp_test_abc',keySecret:'test-placeholder',fetchImpl:async()=>({ok:true,json:async()=>response})});
  await assert.rejects(gateway.captured(order),/Unexpected payment/);
  response={items:[null,{status:'captured',captured:true,refund_status:'partial',amount_refunded:100,method:'upi',amount:200,currency:'INR',id:'pay_abcd',order_id:'order_abcd'}]};
  assert.equal(await gateway.captured(order),undefined);
  response={items:[{...response.items[1],refund_status:null,amount_refunded:0}]};
  assert.equal((await gateway.captured(order)).id,'pay_abcd');
});
test('signed but malformed webhook JSON rejected, unsigned or irrelevant event does not release a job',()=>{
  const secret='test-secret';const sig=b=>createHmac('sha256',secret).update(b).digest('hex');
  const malformed=Buffer.from('null');assert.throws(()=>parseWebhook(malformed,sig(malformed),secret),/Invalid webhook payload/);
  const unrelated=Buffer.from(JSON.stringify({event:'payment.failed'}));assert.equal(parseWebhook(unrelated,sig(unrelated),secret),null);
  assert.throws(()=>parseWebhook(unrelated,'invalid',secret),/Invalid webhook signature/);
});
