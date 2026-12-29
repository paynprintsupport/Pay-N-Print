import { runtime } from '../only-atm/runtime.mjs';
import { KioskError } from '../only-atm/kiosk-service.mjs';
import { createJobs } from '../only-atm/jobs.mjs';
import { jobStore } from '../only-atm/job-store.mjs';
import { razorpay } from '../only-atm/gateway.mjs';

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
    if(!['pair','release','stationStatus','create','quote','checkout','state','poll','event'].includes(op))throw new KioskError(404,'Unknown operation.');
    const {db,verify}=runtime();
    let viewer;
    if(['pair','release','stationStatus'].includes(op)){
      const token=req.headers.authorization;
      if(!token?.startsWith('Bearer '))throw new KioskError(401,'Sign in.');
      viewer=await verify(token.slice(7));
    }
    const service=createJobs({store:jobStore(db),gateway:razorpay({keyId:process.env.ATM_RAZORPAY_KEY_ID,keySecret:process.env.ATM_RAZORPAY_KEY_SECRET}),
      conversionOrigin:process.env.ATM_CONVERSION_ORIGIN,conversionKey:process.env.ATM_CONVERSION_KEY});
    const result=await service[op]({...body,viewer});
    res.end(JSON.stringify(result));
  }catch(e){
    res.statusCode=e instanceof KioskError?e.status:503;
    res.end(JSON.stringify({error:e instanceof KioskError?e.message:'Service unavailable. Please try again.'}));
  }
}
