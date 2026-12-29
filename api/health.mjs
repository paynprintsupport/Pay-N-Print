import { inspectCredential } from '../only-atm/credential.mjs';
// Public status: only configuration presence, never credentials or claims of actual connectivity.
export default function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
  if(req.method!=='GET'){res.statusCode=405;return res.end('{}');}
  const e=process.env;
  const {state:firebaseBackendState}=inspectCredential(e.ATM_FIREBASE_SERVICE_ACCOUNT,e.ATM_FIREBASE_PROJECT_ID,e.ATM_FIREBASE_SERVICE_ACCOUNT_EMAIL);
  return res.end(JSON.stringify({version:'2.1.4-relay',fileMode:e.ATM_FILE_MODE==='relay'?'relay':'server',
    firebaseClient:!!(e.ATM_FIREBASE_PROJECT_ID&&e.ATM_FIREBASE_API_KEY&&e.ATM_FIREBASE_AUTH_DOMAIN),
    firebaseBackend:firebaseBackendState==='configured',firebaseBackendState,
    privateRelay:!!(e.ATM_FILE_MODE==='relay'&&/^[0-9a-f]{64}$/.test(e.ATM_RELAY_KEY??'')),
    paymentTest:!!(e.ATM_RAZORPAY_KEY_ID?.startsWith('rzp_test_')&&e.ATM_RAZORPAY_KEY_SECRET&&e.ATM_RAZORPAY_WEBHOOK_SECRET),
    pilot:true}));
}
