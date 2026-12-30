import {localRuntime} from '../host/local-runtime.mjs';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { kioskStore } from './firestore.mjs';
import { KioskError } from './kiosk-service.mjs';
import { inspectCredential } from './credential.mjs';
import { backendTokenProvider, checkGoogleIdentity } from './firebase-login.mjs';
import { firestoreRest } from './firestore-rest.mjs';
import { publicAvailability } from './availability.mjs';
let restrictedToken;

export function clientConfig() {
  const { ATM_FIREBASE_PROJECT_ID: projectId, ATM_FIREBASE_API_KEY: apiKey,
          ATM_FIREBASE_AUTH_DOMAIN: authDomain } = process.env;
  if (!projectId || !apiKey || !authDomain) throw new KioskError(503, 'Firebase sign-in has not been configured for this deployment.');
  return { projectId, apiKey, authDomain };
}

export function runtime() {
  const { projectId, apiKey } = clientConfig();
  const origin = process.env.ATM_PUBLIC_ORIGIN;
  if (!origin || new URL(origin).protocol !== 'https:') throw new KioskError(503, 'Kiosk website address has not been configured.');
  const admins = new Set((process.env.ATM_SUPER_ADMIN_UIDS ?? '').split(',').map(s => s.trim()).filter(Boolean));
  if(process.env.PNP_SELFHOST==='1'&&!process.env.VERCEL_ENV)return localRuntime({projectId,apiKey,origin,admins});
  if (process.env.ATM_FIREBASE_AUTH_MODE === 'restricted-login') {
    if(process.env.VERCEL_ENV==='production')throw new KioskError(503,'Restricted pilot is not configured for production.');
    restrictedToken ??= backendTokenProvider(process.env);
    const db=firestoreRest({projectId,databaseId:process.env.ATM_DATABASE_ID,token:restrictedToken});
    const app=getApps().find(a=>a.name==='only-atm-verifier')??initializeApp({projectId},'only-atm-verifier');
    return {db,store:kioskStore(db),origin,availability:async id=>publicAvailability((await db.collection('onlyAtmStations').doc(id).get()).data(),process.env),async verify(token){
      let identity;
      try{identity=await getAuth(app).verifyIdToken(token,false);}
      catch(e){if(String(e.code??'').startsWith('auth/'))throw new KioskError(401,'Please sign in again.');throw e;}
      const user=await checkGoogleIdentity(apiKey,identity,token);
      if(user.uid===process.env.ATM_FIREBASE_BACKEND_UID)throw new KioskError(403,'Internal account cannot sign in.');
      return {...user,admin:admins.has(user.uid)};
    }};
  }
  let app = getApps().find(a => a.name === 'only-atm');
  if (!app) {
    const inspected=inspectCredential(process.env.ATM_FIREBASE_SERVICE_ACCOUNT,projectId,process.env.ATM_FIREBASE_SERVICE_ACCOUNT_EMAIL);
    if(inspected.state!=='configured')throw new KioskError(503,'Firebase server access has not been configured.');
    const {credential}=inspected;
    app = initializeApp({ projectId, credential: cert(credential) }, 'only-atm');
  }
  const db = process.env.ATM_DATABASE_ID ? getFirestore(app, process.env.ATM_DATABASE_ID) : getFirestore(app);
  return {
    store: kioskStore(db), db, origin,
    availability:async id=>publicAvailability((await db.collection('onlyAtmStations').doc(id).get()).data(),process.env),
    async verify(token) {
      let identity;
      try { identity = await getAuth(app).verifyIdToken(token, true); }
      catch (e) {
        if (['auth/id-token-expired', 'auth/id-token-revoked', 'auth/argument-error', 'auth/invalid-id-token', 'auth/user-disabled', 'auth/user-not-found'].includes(e.code)) {
          throw new KioskError(401, 'Please sign in again.');
        }
        throw e;
      }
      if (!identity.email_verified || !identity.email || identity.firebase?.sign_in_provider !== 'google.com') {
        throw new KioskError(403, 'Sign in with a verified Google account.');
      }
      return { uid: identity.uid, email: identity.email.toLowerCase(), admin: admins.has(identity.uid) };
    }
  };
}

