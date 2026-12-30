// The default gateway remains sandbox-only. The paid mode is restricted to the self-host build.
export function paymentMode(e){
 return e.PNP_SELFHOST==='1'&&e.PNP_PAYMENT_MODE==='live'&&e.PNP_LIVE_APPROVED==='PHYSICAL_TEST_AND_WEBHOOK_VERIFIED'&&
 e.ATM_PUBLIC_ORIGIN==='https://paynprint.shop'&&!e.VERCEL_ENV?'live':'test';
}
export function paymentConfigured(e){
 const mode=paymentMode(e);
 return new RegExp('^rzp_'+mode+'_[A-Za-z0-9]+$').test(e.ATM_RAZORPAY_KEY_ID??'')&&
 Boolean(e.ATM_RAZORPAY_KEY_SECRET?.trim()&&e.ATM_RAZORPAY_WEBHOOK_SECRET?.trim());
}
