import { createHmac } from 'node:crypto';
import { equal } from './tokens.mjs';
import { KioskError } from './kiosk-service.mjs';

export function razorpay({keyId,keySecret,fetchImpl=fetch}) {
  async function request(path, body) {
    if (!keyId || !keySecret) throw new KioskError(503,'Online payment is not configured.');
    const res = await fetchImpl('https://api.razorpay.com/v1'+path,{
      method:body ? 'POST':'GET',
      headers:{Authorization:'Basic '+Buffer.from(keyId+':'+keySecret).toString('base64'),'Content-Type':'application/json'},
      body:body ? JSON.stringify(body):undefined, signal:AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new KioskError(502,'Payment gateway is temporarily unavailable.');
    return res.json();
  }
  return {
    keyId,configured:!!keyId&&!!keySecret,
    async checkTestConnection(){
      if(!/^rzp_test_[A-Za-z0-9]+$/.test(keyId??'')||!keySecret)throw new KioskError(503,'Razorpay test credentials are not configured.');
      // Read-only sandbox request; never create a payment or return orders.
      const result=await request('/orders?count=1');
      if(!Array.isArray(result?.items))throw new KioskError(502,'Unexpected payment gateway response.');
      return {verified:true};
    },
    async create(amount, receipt) {
      const order = await request('/orders',{amount,currency:'INR',receipt});
      if (!/^order_[A-Za-z0-9]+$/.test(order.id) || order.amount !== amount || order.currency !== 'INR') throw new KioskError(502,'Unexpected gateway order.');
      return order.id;
    },
    async captured(order) {
      const response = await request('/orders/'+encodeURIComponent(order.gatewayId)+'/payments');
      return (response.items ?? []).find(p=>p.status==='captured' && p.order_id===order.gatewayId &&
        p.amount===order.amountPaise && p.currency==='INR' && p.method==='upi' && /^pay_[A-Za-z0-9]+$/.test(p.id));
    },
    verifyCallback(order, body) {
      if (!keySecret) return false;
      if (body.razorpay_order_id !== order.gatewayId || !/^pay_[A-Za-z0-9]+$/.test(body.razorpay_payment_id ?? '')) return false;
      return equal(body.razorpay_signature, createHmac('sha256',keySecret).update(order.gatewayId+'|'+body.razorpay_payment_id).digest('hex'));
    }
  };
}
