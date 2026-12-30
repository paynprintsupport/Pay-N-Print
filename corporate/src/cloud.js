import {initializeApp} from 'firebase/app';
import {getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut, setPersistence, browserSessionPersistence} from 'firebase/auth';
import {getFirestore, serverTimestamp, collection, getDoc, doc, setDoc, updateDoc, query, where, getDocs, orderBy, limit} from 'firebase/firestore';
const env=import.meta.env;
const app=initializeApp({apiKey:env.VITE_FIREBASE_API_KEY, projectId:env.VITE_FIREBASE_PROJECT_ID,
 authDomain:env.VITE_FIREBASE_AUTH_DOMAIN,appId:env.VITE_FIREBASE_APP_ID,storageBucket:env.VITE_FIREBASE_STORAGE_BUCKET});
const auth=getAuth(app),db=getFirestore(app);
export const canUpload=env.VITE_ENABLE_PDF_UPLOAD==='true' && !!env.VITE_FIREBASE_STORAGE_BUCKET;
const orders=collection(db,'pnpOrders');
export async function observe(fn){
 await setPersistence(auth,browserSessionPersistence);
 onAuthStateChanged(auth,async u=>{
   fn(u,false);
   if(!u)return;
   const active=await getDoc(doc(db,'pnpStaff',u.uid)).then(r=>r.data()?.active===true).catch(()=>false);
   if(auth.currentUser?.uid===u.uid)fn(u,active);
 });
}
export const login=()=>signInWithPopup(auth,new GoogleAuthProvider());
export const logout=()=>signOut(auth);
function identity(){
 const user=auth.currentUser;
 if(!user?.emailVerified||!user.email)throw Error('login');
 return {owner:user.uid,email:user.email,createdAt:serverTimestamp()};
}
export async function join(city){
 const user=identity();await setDoc(doc(db,'pnpFranchise',user.owner),{...user,city});
}
async function blobAPI(owner,id){
 const sdk=await import('firebase/storage');
 const file=sdk.ref(sdk.getStorage(app),'pnp/'+owner+'/'+id+'/document.pdf');
 return {sdk,file};
}
export async function sendOrder(q,pdf){
 const user=identity(),ref=doc(orders);
 if(pdf&&(!canUpload||pdf.size>10485760))throw Error('disabled');
 const order={...user,pages:q.pages,copies:q.copies,paper:q.paper,sides:q.sides,estimate:q.amount,upload:!!pdf,state:pdf?'awaiting_file':'requested'};
 await setDoc(ref,order);
 if(pdf){
  try{
   const {sdk,file}=await blobAPI(user.owner,ref.id);
   await sdk.uploadBytes(file,pdf,{contentType:'application/pdf',cacheControl:'private,no-store'});
   await updateDoc(ref,{state:'requested'});
  }catch(e){
   // A network failure can hide a successful write. Never silently create a second order.
   const current=await getDoc(ref).catch(()=>null);
   if(current?.data()?.state==='requested')return ref.id;
   throw Error('file-uncertain');
  }
 }
 return ref.id;
}
export async function list(staff){
 const user=identity();
 const q=staff?query(orders,orderBy('createdAt','desc'),limit(80)):query(orders,where('owner','==',user.owner));
 const snapshot=await getDocs(q);
 return snapshot.docs.map(s=>({id:s.id,...s.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));
}
export function change(id,state){return updateDoc(doc(orders,id),{state});}
export async function download(row){
 const {sdk,file}=await blobAPI(row.owner,row.id);
 return sdk.getBlob(file,10485760);
}
export async function erase(row){
 const {sdk,file}=await blobAPI(row.owner,row.id);
 return sdk.deleteObject(file);
}
