import {initializeApp,cert,getApps} from 'firebase-admin/app';
import {createRazorpayClient} from './razorpay.mjs';
import {ensure} from '../src/workflow.mjs';

export function database(settings){
  const {projectId,emulator}=settings;
  const existing=getApps().find(a=>a.name==='print-pilot');
  if(existing)return existing;
  if(emulator)return initializeApp({projectId},'print-pilot');
  const service=JSON.parse(process.env.PNP_ADMIN_JSON);
  ensure(service.project_id===projectId,'unconfigured');
  return initializeApp({projectId,credential:cert(service)},'print-pilot');
}
export function gateway(mode){
  if(mode!=='razorpay-test')return null;
  const key=process.env.RAZORPAY_KEY_ID,secret=process.env.RAZORPAY_KEY_SECRET;
  return {key,secret,client:createRazorpayClient(key,secret)};
}
