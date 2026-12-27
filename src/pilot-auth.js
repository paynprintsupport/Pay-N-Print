import {initializeApp} from 'firebase/app';
import {getAuth,connectAuthEmulator,GoogleAuthProvider,signInWithCredential,signInWithPopup,
  setPersistence,browserSessionPersistence,signOut} from 'firebase/auth';
import {ensure} from './workflow.mjs';

export async function connect(){
  const r=await fetch('/api/pilot',{cache:'no-store'});
  ensure(r.ok,'unavailable');
  const config=await r.json();
  const {apiKey,authDomain,projectId,appId}=config;
  const auth=getAuth(initializeApp({apiKey,authDomain,projectId,appId},'print-pilot'));
  if(config.emulator){
    ensure(location.hostname==='127.0.0.1'&&config.projectId==='demo-paynprint');
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  }
  await setPersistence(auth,browserSessionPersistence);
  await auth.authStateReady();
  async function login(role){
    if(config.emulator){
      const sub=role==='staff'?'desk':'customer';
      const mock={sub,email:sub+'@example.test',email_verified:true};
      await signInWithCredential(auth,GoogleAuthProvider.credential(JSON.stringify(mock)));
    }else await signInWithPopup(auth,new GoogleAuthProvider());
  }
  async function call(action,body={}){
    ensure(auth.currentUser,'signin');
    const token=await auth.currentUser.getIdToken();
    const reply=await fetch('/api/pilot',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(45000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({...body,action})});
    const result=await reply.json();
    ensure(reply.ok,result.error||'failed');
    return result;
  }
  return {call,login,station:config.station===true,emulator:config.emulator,mode:config.mode,active:()=>!!auth.currentUser,logout:()=>signOut(auth)};
}
export async function checkout(data){
  ensure(/^rzp_test_[a-zA-Z0-9]+$/.test(data.key)&&data.currency==='INR','payment');
  if(!window.Razorpay)await new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://checkout.razorpay.com/v1/checkout.js';
    script.onload=resolve;script.onerror=reject;document.head.append(script);
  });
  return new Promise(resolve=>{
    const box=new window.Razorpay({...data,name:'PayNPrint',description:'Test order only',
      handler:proof=>resolve(proof),modal:{ondismiss:()=>resolve(null)}});
    box.open();
  });
}
