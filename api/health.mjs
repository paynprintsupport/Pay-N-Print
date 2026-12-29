import { inspectCredential } from '../only-atm/credential.mjs';
import { backendState } from '../only-atm/firebase-login.mjs';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
  if(req.method!=='GET'){res.statusCode=405;return res.end('{}');}
  const e=process.env;
  if(new URL(req.url??'/api/health','http://localhost').searchParams.has('op')){res.statusCode=404;return res.end('{}');}
  const restricted=e.ATM_FIREBASE_AUTH_MODE==='restricted-login';
  const firebaseBackendState=restricted?backendState(e):inspectCredential(e.ATM_FIREBASE_SERVICE_ACCOUNT,e.ATM_FIREBASE_PROJECT_ID,e.ATM_FIREBASE_SERVICE_ACCOUNT_EMAIL).state;
  return res.end(JSON.stringify({version:'2.3.1-qr-agent',fileMode:e.ATM_FILE_MODE==='relay'?'relay':'server',
    firebaseClient:!!(e.ATM_FIREBASE_PROJECT_ID&&e.ATM_FIREBASE_API_KEY&&e.ATM_FIREBASE_AUTH_DOMAIN),
    firebaseBackend:firebaseBackendState==='configured',firebaseBackendState,backendMode:restricted?'restricted-login':'service-account',
    superAdminConfigured:!!e.ATM_SUPER_ADMIN_UIDS?.trim(),
    privateRelay:!!(e.ATM_FILE_MODE==='relay'&&/^[0-9a-f]{64}$/.test(e.ATM_RELAY_KEY??'')),
    paymentTest:!!(e.ATM_RAZORPAY_KEY_ID?.startsWith('rzp_test_')&&e.ATM_RAZORPAY_KEY_SECRET&&e.ATM_RAZORPAY_WEBHOOK_SECRET),
    pilot:true}));
}
