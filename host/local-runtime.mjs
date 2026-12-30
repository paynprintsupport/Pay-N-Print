import {join} from 'node:path';
import {getApps,initializeApp} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {sqliteStore} from './sqlite.mjs';
import {kioskStore} from '../only-atm/firestore.mjs';
import {KioskError} from '../only-atm/kiosk-service.mjs';
import {checkGoogleIdentity} from '../only-atm/firebase-login.mjs';
import {publicAvailability} from '../only-atm/availability.mjs';
import {paymentMode} from '../only-atm/payment-mode.mjs';
let instance;
export function localDb(e=process.env){
 if(!e.PNP_DATA_DIR)throw new Error('Private server data folder missing');
 const mode=paymentMode(e)==='live'?'live':'test';
 const key=join(e.PNP_DATA_DIR,mode,'paynprint.sqlite');
 if(instance&&instance.key!==key)throw Error('Restart the server before changing data mode');
 if(!instance)instance={key,db:sqliteStore(key)};
 return instance.db;
}
export function localRuntime({projectId,apiKey,origin,admins}){
 const db=localDb(),app=getApps().find(a=>a.name==='pnp-selfhost-verifier')??initializeApp({projectId},'pnp-selfhost-verifier');
 return {db,store:kioskStore(db),origin,availability:async id=>publicAvailability((await db.collection('onlyAtmStations').doc(id).get()).data(),process.env),
  async verify(token){
   let identity;
   try{identity=await getAuth(app).verifyIdToken(token,false)}
   catch(e){if(String(e.code??'').startsWith('auth/'))throw new KioskError(401,'Please sign in again.');throw e}
   const user=await checkGoogleIdentity(apiKey,identity,token);
   return {...user,admin:admins.has(user.uid)};
  }};
}
