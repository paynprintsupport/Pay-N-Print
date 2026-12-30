import {paymentMode,paymentConfigured} from './payment-mode.mjs';
// Preview-only payment configuration; live keys cannot enable this pilot.
export function testPaymentConfigured(e) {
  return /^rzp_test_[A-Za-z0-9]+$/.test(e.ATM_RAZORPAY_KEY_ID??'')
    && Boolean(e.ATM_RAZORPAY_KEY_SECRET?.trim())
    && Boolean(e.ATM_RAZORPAY_WEBHOOK_SECRET?.trim());
}

// A customer can see only availability, not any machine credential, job, or owner data.
export function publicAvailability(station, e, now=Date.now()) {
  const relay=e.ATM_FILE_MODE==='relay';
  const paired=typeof station?.secretHash==='string'&&station.secretHash.length>0;
  const age=now-(station?.heartbeat??0);
  const fresh=paired&&Number.isFinite(age)&&age>=0&&age<45000;
  const printerReady=fresh&&station.ready===true&&!station.hold;
  const converterReady=relay?fresh&&station.relayReady===true:Boolean(e.ATM_CONVERSION_ORIGIN&&e.ATM_CONVERSION_KEY);
  const queueAvailable=!relay||(station?.relayJobs?.length??0)<4;
  const uploadReady=Boolean(printerReady&&converterReady&&queueAvailable);
  let state='offline';
  if(fresh)state=station.hold?'review':!printerReady||!queueAvailable?'busy':!converterReady?'converter':'ready';
  return {state,printerReady:Boolean(printerReady),converterReady:Boolean(converterReady),
    colourReady:Boolean(printerReady&&station.colour===true),uploadReady,paymentTestConfigured:testPaymentConfigured(e),paymentConfigured:paymentConfigured(e),paymentMode:paymentMode(e),
    fileMode:relay?'relay':'server'};
}
