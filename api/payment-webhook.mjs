import { runtime } from '../only-atm/runtime.mjs';
import { KioskError } from '../only-atm/kiosk-service.mjs';
import { createJobs } from '../only-atm/jobs.mjs';
import { jobStore } from '../only-atm/job-store.mjs';
import { razorpay } from '../only-atm/gateway.mjs';
import { parseWebhook } from '../only-atm/webhook.mjs';

// Vercel Web-standard function: signature verification uses the original request bytes.
export async function POST(request) {
  try {
    const raw=Buffer.from(await request.arrayBuffer());
    if(raw.length>1000000)throw new KioskError(413,'Webhook too large.');
    const payload=parseWebhook(raw,request.headers.get('x-razorpay-signature'),process.env.ATM_RAZORPAY_WEBHOOK_SECRET);
    if(!payload)return Response.json({received:true});
    const {db}=runtime();
    const service=createJobs({store:jobStore(db),gateway:razorpay({keyId:process.env.ATM_RAZORPAY_KEY_ID,keySecret:process.env.ATM_RAZORPAY_KEY_SECRET}),
      conversionOrigin:process.env.ATM_CONVERSION_ORIGIN,conversionKey:process.env.ATM_CONVERSION_KEY});
    return Response.json(await service.webhook(payload));
  }catch(e){
    return Response.json({error:e instanceof KioskError?e.message:'Temporary webhook failure.'},{status:e instanceof KioskError?e.status:503});
  }
}
