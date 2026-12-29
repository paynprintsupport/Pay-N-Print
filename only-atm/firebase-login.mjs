import {KioskError} from './kiosk-service.mjs';
const BASE='https://identitytoolkit.googleapis.com/v1/accounts:';
export async function authRequest(apiKey,op,body,{fetchImpl=fetch}={}){
  if(!['signInWithPassword','signUp','lookup'].includes(op))throw Error('Invalid authentication operation');
  const response=await fetchImpl(BASE+op+'?key='+encodeURIComponent(apiKey),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)
  });
  const result=await response.json();
  if(!response.ok){
    const e=Error('Firebase authentication request rejected.');e.code=String(result?.error?.message??'AUTH_ERROR').split(' : ')[0];e.status=response.status;throw e;
  }
  return result;
}
const required=(e)=>e.ATM_FIREBASE_BACKEND_EMAIL&&typeof e.ATM_FIREBASE_BACKEND_PASSWORD==='string'&&e.ATM_FIREBASE_BACKEND_PASSWORD.length>=32;
export function backendState(e){
  if(!required(e))return 'missing_backend_login';
  if(!e.ATM_FIREBASE_BACKEND_UID)return 'backend_account_pending';
  return 'configured';
}
export async function bootstrapBackend(e,{fetchImpl=fetch,now=Date.now}={}){
  // Only a fixed, server-configured identity can be created. The short expiration applies to immutable older deployments.
  if(e.ATM_FIREBASE_AUTH_MODE!=='restricted-login'||e.VERCEL_ENV==='production'||!required(e)||
    !Number.isSafeInteger(Number(e.ATM_FIREBASE_BOOTSTRAP_UNTIL))||now()>Number(e.ATM_FIREBASE_BOOTSTRAP_UNTIL)||
    e.ATM_FIREBASE_BACKEND_UID)throw new KioskError(404,'Backend setup is not enabled.');
  const body={email:e.ATM_FIREBASE_BACKEND_EMAIL,password:e.ATM_FIREBASE_BACKEND_PASSWORD,returnSecureToken:true};
  let result;
  try{result=await authRequest(e.ATM_FIREBASE_API_KEY,'signInWithPassword',body,{fetchImpl});}
  catch(err){
    if(!['EMAIL_NOT_FOUND','INVALID_LOGIN_CREDENTIALS','INVALID_PASSWORD'].includes(err.code))throw err;
    result=await authRequest(e.ATM_FIREBASE_API_KEY,'signUp',body,{fetchImpl});
  }
  if(typeof result.localId!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(result.localId)||result.email!==body.email)throw Error('Unexpected backend identity');
  // Never return an ID/refresh token or password.
  return {state:'account_ready',uid:result.localId};
}
export function backendTokenProvider(e,{fetchImpl=fetch,now=Date.now}={}){
  if(backendState(e)!=='configured')throw new KioskError(503,'Restricted Firebase backend has not been configured.');
  let cached=null,pending=null;
  return async function token(){
    if(cached&&cached.until>now()+60000)return cached.idToken;
    if(!pending)pending=(async()=>{
      const r=await authRequest(e.ATM_FIREBASE_API_KEY,'signInWithPassword',{email:e.ATM_FIREBASE_BACKEND_EMAIL,password:e.ATM_FIREBASE_BACKEND_PASSWORD,returnSecureToken:true},{fetchImpl});
      if(r.localId!==e.ATM_FIREBASE_BACKEND_UID||r.email!==e.ATM_FIREBASE_BACKEND_EMAIL||typeof r.idToken!=='string'||!Number.isFinite(Number(r.expiresIn)))throw Error('Backend identity mismatch.');
      cached={idToken:r.idToken,until:now()+Number(r.expiresIn)*1000};
      return cached.idToken;
    })();
    try{return await pending;}finally{pending=null;}
  }
}
export async function checkGoogleIdentity(apiKey,identity,idToken,{fetchImpl=fetch}={}){
  if(!identity?.uid||!identity.email_verified||!identity.email||identity.firebase?.sign_in_provider!=='google.com')
    throw new KioskError(403,'Sign in with a verified Google account.');
  let data;
  try{data=await authRequest(apiKey,'lookup',{idToken},{fetchImpl});}
  catch(e){
    if(['INVALID_ID_TOKEN','TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND','INVALID_LOGIN_CREDENTIALS'].includes(e.code))throw new KioskError(401,'Please sign in again.');
    throw e;
  }
  const u=data.users?.[0];
  if(!u||u.disabled===true||u.localId!==identity.uid||u.email?.toLowerCase()!==identity.email.toLowerCase()||u.emailVerified!==true||
     (u.validSince&&Number(identity.auth_time)<Number(u.validSince)))throw new KioskError(401,'Please sign in again.');
  return {uid:identity.uid,email:identity.email.toLowerCase()};
}
