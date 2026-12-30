import { runtime } from '../only-atm/runtime.mjs';
import { KioskError } from '../only-atm/kiosk-service.mjs';
import {paymentMode,paymentConfigured} from '../only-atm/payment-mode.mjs';
import { razorpay } from '../only-atm/gateway.mjs';
import { jobRuntime } from '../only-atm/job-runtime.mjs';

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  try {
    if(req.method!=='POST')throw new KioskError(405,'Use POST.');
    if(req.headers['content-type']?.split(';')[0]!=='application/json')throw new KioskError(415,'Send JSON.');
    let body=req.body;
    if(typeof body==='string')try{body=JSON.parse(body);}catch{throw new KioskError(400,'Invalid JSON.');}
    if(!body||typeof body!=='object'||Array.isArray(body))throw new KioskError(400,'Invalid request.');
    const op=new URL(req.url,'http://localhost').searchParams.get('op');
    if(!['probe','pair','release','stationStatus','paymentStatus','create','quote','checkout','state','poll','event','relayChunk','relayFinish','relayRead','relayResult','cancel'].includes(op))throw new KioskError(404,'Unknown operation.');
    const {db,verify,origin}=runtime();
    let viewer;
    if(['pair','release','stationStatus','paymentStatus'].includes(op)){
      const token=req.headers.authorization;
      if(!token?.startsWith('Bearer '))throw new KioskError(401,'Sign in.');
      viewer=await verify(token.slice(7));
    }
    if(op==='paymentStatus'){
      if(!viewer?.admin)throw new KioskError(403,'Super admin access required.');
      const e=process.env,configured=paymentConfigured(e);
      if(!configured)return res.end(JSON.stringify({configured:false,verified:false}));
      try{await razorpay({mode:paymentMode(e),keyId:e.ATM_RAZORPAY_KEY_ID,keySecret:e.ATM_RAZORPAY_KEY_SECRET}).checkTestConnection();
        return res.end(JSON.stringify({configured:true,verified:true}));
      }catch{return res.end(JSON.stringify({configured:true,verified:false}));}
    }
    const service=jobRuntime(db);
    const result=await service[op]({...body,viewer});
    res.end(JSON.stringify(op==='pair'?{...result,origin}:result));
  }catch(e){
    res.statusCode=e instanceof KioskError?e.status:503;
    res.end(JSON.stringify({error:e instanceof KioskError?e.message:'Service unavailable. Please try again.'}));
  }
}
