import {paymentMode,paymentConfigured} from '../only-atm/payment-mode.mjs';
import {localDb} from '../host/local-runtime.mjs';
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');
 if(req.method!=='GET'){res.statusCode=405;return res.end('{}')}
 if(new URL(req.url,'http://localhost').searchParams.size){res.statusCode=404;return res.end('{}')}
 const e=process.env;let storage=false;
 try{await localDb(e).collection('onlyAtmAccounts').doc('paynprint_connection_probe').get();storage=true}catch{}
 res.end(JSON.stringify({version:'3.0.0-selfhost',selfhost:true,storage,
  firebaseClient:!!(e.ATM_FIREBASE_PROJECT_ID&&e.ATM_FIREBASE_API_KEY&&e.ATM_FIREBASE_AUTH_DOMAIN),superAdminConfigured:!!e.ATM_SUPER_ADMIN_UIDS?.trim(),
  privateRelay:e.ATM_FILE_MODE==='relay'&&/^[0-9a-f]{64}$/.test(e.ATM_RELAY_KEY??''),paymentConfigured:paymentConfigured(e),paymentMode:paymentMode(e)}));
}
