import { inspectCredential } from '../only-atm/credential.mjs';
import { backendState,bootstrapBackend } from '../only-atm/firebase-login.mjs';
import { runtime } from '../only-atm/runtime.mjs';
import { randomUUID } from 'node:crypto';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
  if(req.method!=='GET'){res.statusCode=405;return res.end('{}');}
  const e=process.env,op=new URL(req.url??'/api/health','http://localhost').searchParams.get('op');
  const restricted=e.ATM_FIREBASE_AUTH_MODE==='restricted-login';
  if(op==='bootstrap-backend'){
    try{return res.end(JSON.stringify(await bootstrapBackend(e)));}
    catch(err){
      const code=['OPERATION_NOT_ALLOWED','EMAIL_EXISTS','INVALID_EMAIL','WEAK_PASSWORD','API_KEY_INVALID','TOO_MANY_ATTEMPTS_TRY_LATER'].includes(err.code)?err.code:'setup_unavailable';
      res.statusCode=400;return res.end(JSON.stringify({state:code}));
    }
  }
  if(op==='probe-write'){
    if(!restricted||e.VERCEL_ENV==='production'||!e.ATM_FIREBASE_BACKEND_UID||Date.now()>Number(e.ATM_FIREBASE_PROBE_UNTIL??0)){
      res.statusCode=404;return res.end('{}');
    }
    // No real order, no customer content; unique ephemeral provisioning document.
    const db=runtime().db,ref=db.collection('onlyAtmProvisionRequests').doc('probe-'+randomUUID());
    let created=false;
    try{
      await db.runTransaction(async tx=>{const before=await tx.get(ref);if(before.exists)throw Error('Collision');tx.create(ref,{pilotProbe:true});});
      created=true;const read=await ref.get();
      if(!read.exists||read.data().pilotProbe!==true)throw Error('Read verification failed');
      const b=db.batch();b.delete(ref);await b.commit();created=false;
      if((await ref.get()).exists)throw Error('Deletion verification failed');
      return res.end(JSON.stringify({state:'read_write_delete_verified'}));
    }catch(err){
      if(created)try{const b=db.batch();b.delete(ref);await b.commit();created=false;}catch{}
      res.statusCode=503;return res.end(JSON.stringify({state:'probe_failed',code:['PERMISSION_DENIED','UNAUTHENTICATED','NOT_FOUND','FAILED_PRECONDITION'].includes(err.code)?err.code:'unavailable',cleanupPending:created}));
    }
  }
  const firebaseBackendState=restricted?backendState(e):inspectCredential(e.ATM_FIREBASE_SERVICE_ACCOUNT,e.ATM_FIREBASE_PROJECT_ID,e.ATM_FIREBASE_SERVICE_ACCOUNT_EMAIL).state;
  return res.end(JSON.stringify({version:'2.2.0-restricted',fileMode:e.ATM_FILE_MODE==='relay'?'relay':'server',
    firebaseClient:!!(e.ATM_FIREBASE_PROJECT_ID&&e.ATM_FIREBASE_API_KEY&&e.ATM_FIREBASE_AUTH_DOMAIN),
    firebaseBackend:firebaseBackendState==='configured',firebaseBackendState,backendMode:restricted?'restricted-login':'service-account',
    privateRelay:!!(e.ATM_FILE_MODE==='relay'&&/^[0-9a-f]{64}$/.test(e.ATM_RELAY_KEY??'')),
    paymentTest:!!(e.ATM_RAZORPAY_KEY_ID?.startsWith('rzp_test_')&&e.ATM_RAZORPAY_KEY_SECRET&&e.ATM_RAZORPAY_WEBHOOK_SECRET),
    pilot:true}));
}
