import {advance,ensure} from '../src/workflow.mjs';
import { createHmac, timingSafeEqual } from 'node:crypto';
export function validHmac(secret, data, signature) {
  if(typeof secret!=='string'||!secret||typeof signature!=='string'||!/^([a-f0-9]{64})$/i.test(signature))return false;
  const expected=createHmac('sha256',secret).update(data).digest();
  return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
export function validCheckoutSignature(secret,orderId,paymentId,signature) {
  return validHmac(secret,orderId+'|'+paymentId,signature);
}
export function matchesCapture(payment,orderId,amount) {
  return !!payment && typeof payment.id==='string' && /^pay_[A-Za-z0-9]+$/.test(payment.id) &&
    payment.order_id===orderId && payment.amount===amount && payment.currency==='INR' &&
    payment.status==='captured' && payment.captured===true && payment.amount_refunded===0;
}
// Run inside the order transaction for checkout, reconciliation and webhooks.
// The stored payment is the durable duplicate check across different event IDs.
export function confirmCapture(row,external,payment,now=Date.now()){
  ensure(row?.mode==='razorpay-test'&&row.external===external&&row.expires>now,'conflict');
  ensure(matchesCapture(payment,external,row.amount),'payment');
  if(row.payment){
    ensure(row.payment===payment.id,'conflict');
    return row;
  }
  ensure(row.state==='pending','conflict');
  return {...advance(row,{role:'provider'},'capture',now),payment:payment.id};
}
export function createRazorpayClient(key,secret,fetcher=fetch) {
  if(!/^rzp_test_[A-Za-z0-9]+$/.test(key)||!secret)throw new Error('Use Razorpay Test Mode credentials only');
  async function call(path,method='GET',body) {
    const res=await fetcher('https://api.razorpay.com/v1'+path,{method,headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),cache:'no-store',redirect:'error'});
    if(!res.ok)throw new Error('Razorpay API request failed ('+res.status+')');
    return res.json();
  }
  const valid=(value,prefix)=>{if(typeof value!=='string'||!new RegExp('^'+prefix+'_[A-Za-z0-9]+$').test(value))throw new Error('Invalid provider reference');return value;};
  return {
    createOrder:(amount,receipt)=>call('/orders','POST',{amount,currency:'INR',receipt,partial_payment:false}),
    fetchPayment:id=>call('/payments/'+valid(id,'pay')),
    fetchPayments:order=>call('/orders/'+valid(order,'order')+'/payments')
  };
}
