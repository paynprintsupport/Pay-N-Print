import {createHmac,randomBytes} from 'node:crypto';
import {receiveEvent} from '../server/payment-events.mjs';

// No merchant or Firebase request can be made by these fixtures.
export function eventFixture(connect){
  const env={
    VERCEL:'1',VERCEL_ENV:'preview',PNP_PILOT_MODE:'firebase',PNP_GATEWAY:'razorpay-test',
    PNP_PROJECT_ID:'demo-paynprint',PNP_WEB_KEY:'demo',PNP_WEB_APP_ID:'demo',
    PNP_TESTER_UIDS:'demo',PNP_STAFF_UIDS:'desk',PNP_ADMIN_JSON:'{}',
    RAZORPAY_KEY_ID:'rzp_test_example',RAZORPAY_KEY_SECRET:randomBytes(32).toString('hex'),
    PNP_RAZORPAY_TEST_WEBHOOK_SECRET:randomBytes(32).toString('hex')
  };
  const payment={entity:'payment',id:'pay_sample',order_id:'order_sample',currency:'INR',
    status:'captured',amount:400,amount_refunded:0,captured:true};
  const order={entity:'order',id:payment.order_id,amount:400,amount_paid:400,amount_due:0,status:'paid',currency:'INR'};
  const body=(event='payment.captured',p={},o={})=>JSON.stringify({
    entity:'event',event,payload:{payment:{entity:{...payment,...p}},
      ...(event==='order.paid'?{order:{entity:{...order,...o}}}:{})}
  },null,2)+'\n';
  const sign=bytes=>createHmac('sha256',env.PNP_RAZORPAY_TEST_WEBHOOK_SECRET).update(bytes).digest('hex');
  async function send(raw=body(),headers={},overrides={},method='POST'){
    const request=new Request('http://localhost/api/razorpay-test',{
      method,body:method==='POST'?raw:undefined,
      headers:{'content-type':'application/json; charset=utf-8','x-razorpay-signature':sign(raw),
        'x-razorpay-event-id':'evt_sample',...headers}
    });
    return (await receiveEvent(request,{...env,...overrides},connect)).status;
  }
  return {body,sign,send,env,payment};
}
