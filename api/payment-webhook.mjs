import { runtime } from '../only-atm/runtime.mjs';
import { KioskError } from '../only-atm/kiosk-service.mjs';
import { jobRuntime } from '../only-atm/job-runtime.mjs';
import { parseWebhook } from '../only-atm/webhook.mjs';

// Vercel Web-standard function: signature verification uses the original request bytes.
export async function POST(request) {
  try {
    const raw=Buffer.from(await request.arrayBuffer());
    if(raw.length>1000000)throw new KioskError(413,'Webhook too large.');
    const payload=parseWebhook(raw,request.headers.get('x-razorpay-signature'),process.env.ATM_RAZORPAY_WEBHOOK_SECRET);
    if(!payload)return Response.json({received:true});
    const {db}=runtime();
    const service=jobRuntime(db);
    return Response.json(await service.webhook(payload));
  }catch(e){
    return Response.json({error:e instanceof KioskError?e.message:'Temporary webhook failure.'},{status:e instanceof KioskError?e.status:503});
  }
}
