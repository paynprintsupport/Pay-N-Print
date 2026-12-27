import {ensure} from '../src/workflow.mjs';
export const DEMO_PROJECT='demo-paynprint';
export function config(env=process.env){
  const station=!!env.PNP_STATION_TOKEN&&env.PNP_STATION_TOKEN.length>=32&&env.PNP_STATION_TOKEN!==env.PNP_AGENT_TOKEN;
  const local=env.PNP_LOCAL==='1'&&!env.VERCEL&&!env.VERCEL_ENV;
  const preview=env.VERCEL_ENV==='preview'&&env.VERCEL==='1';
  if(local&&env.PNP_PILOT_MODE==='emulator'){
    ensure(env.FIREBASE_AUTH_EMULATOR_HOST==='127.0.0.1:9099'&&env.FIRESTORE_EMULATOR_HOST==='127.0.0.1:8080','unconfigured');
    return {station,emulator:true,mode:'demo',projectId:DEMO_PROJECT,apiKey:'demo-only',authDomain:DEMO_PROJECT+'.firebaseapp.com',appId:'local-only'};
  }
  if(!(preview||local)||env.PNP_PILOT_MODE!=='firebase')return null;
  ensure(!env.FIREBASE_AUTH_EMULATOR_HOST&&!env.FIRESTORE_EMULATOR_HOST&&!env.FIREBASE_EMULATOR_HUB,'unconfigured');
  const {PNP_PROJECT_ID:projectId,PNP_WEB_KEY:apiKey,PNP_WEB_APP_ID:appId,PNP_GATEWAY:mode='demo'}=env;
  ensure(projectId&&apiKey&&appId&&env.PNP_TESTER_UIDS&&env.PNP_STAFF_UIDS&&env.PNP_ADMIN_JSON,'unconfigured');
  ensure(['demo','razorpay-test'].includes(mode),'unconfigured');
  if(mode==='razorpay-test')ensure(/^rzp_test_[a-zA-Z0-9]+$/.test(env.RAZORPAY_KEY_ID)&&env.RAZORPAY_KEY_SECRET,'unconfigured');
  return {station,emulator:false,mode,projectId,apiKey,authDomain:projectId+'.firebaseapp.com',appId};
}
export function identity(token,settings,env=process.env){
  ensure(token?.email_verified===true&&token.firebase?.sign_in_provider==='google.com'&&token.uid,'forbidden');
  const has=key=>(env[key]||'').split(',').map(v=>v.trim()).includes(token.uid);
  const staff=settings.emulator?token.email==='desk@example.test':has('PNP_STAFF_UIDS');
  ensure(staff||settings.emulator||has('PNP_TESTER_UIDS'),'forbidden');
  return {uid:token.uid,role:staff?'staff':'customer'};
}
