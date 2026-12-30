import { createHmac } from 'node:crypto';
import { equal } from './tokens.mjs';
import { KioskError } from './kiosk-service.mjs';

export function razorpay({keyId,keySecret,mode='test',fetchImpl=fetch}) {
  // The test default rejects live keys. The self-host runtime explicitly selects its gated mode.
  const configured=['test','live'].includes(mode)&&new RegExp('^rzp_'+mode+'_[A-Za-z0-9]+$').test(keyId??'')&&typeof keySecret==='string'&&keySecret.trim().length>0;
  async function request(path, body) {
    if (!configured) throw new KioskError(503,'Razorpay '+mode+' credentials are not configured.');
    const res = await fetchImpl('https://api.razorpay.com/v1'+path,{
      method:body ? 'POST':'GET',
      headers:{Authorization:'Basic '+Buffer.from(keyId+':'+keySecret).toString('base64'),'Content-Type':'application/json'},
      body:body ? JSON.stringify(body):undefined, signal:AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new KioskError(502,'Payment gateway is temporarily unavailable.');
    return res.json();
  }
  return {
    keyId:configured?keyId:undefined,configured,
    async checkTestConnection(){
      if(!configured)throw new KioskError(503,'Razorpay '+mode+' credentials are not configured.');
      // Read-only sandbox request; never create a payment or return orders.
      const result=await request('/orders?count=1');
      if(!Array.isArray(result?.items))throw new KioskError(502,'Unexpected payment gateway response.');
      return {verified:true};
    },
    async create(amount, receipt) {
      if(!Number.isSafeInteger(amount)||amount<=0||typeof receipt!=='string'||!/^[a-f0-9-]{36}$/.test(receipt))throw new KioskError(400,'Invalid '+mode+' order.');
      const order = await request('/orders',{amount,currency:'INR',receipt});
      if (!/^order_[A-Za-z0-9]+$/.test(order.id) || order.amount !== amount || order.currency !== 'INR') throw new KioskError(502,'Unexpected gateway order.');
      return order.id;
    },
    async captured(order) {
      const response = await request('/orders/'+encodeURIComponent(order.gatewayId)+'/payments');
      if(!Array.isArray(response?.items))throw new KioskError(502,'Unexpected payment gateway response.');
      // A captured status is not enough: the exact UPI payment must still be unrefunded.
      return response.items.find(p=>p&&p.status==='captured'&&p.captured===true&&p.refund_status===null&&p.amount_refunded===0&&p.order_id===order.gatewayId&&
        p.amount===order.amountPaise&&p.currency==='INR'&&p.method==='upi'&&typeof p.id==='string'&&/^pay_[A-Za-z0-9]+$/.test(p.id));
    },
    verifyCallback(order, body) {
      if (!configured || !body || typeof body!=='object') return false;
      if (body.razorpay_order_id !== order.gatewayId || !/^pay_[A-Za-z0-9]+$/.test(body.razorpay_payment_id ?? '')) return false;
      return equal(body.razorpay_signature, createHmac('sha256',keySecret).update(order.gatewayId+'|'+body.razorpay_payment_id).digest('hex'));
    }
  };
}
