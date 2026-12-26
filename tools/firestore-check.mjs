// Local-only tests. See README.md for emulator instructions.
import {initializeTestEnvironment, assertSucceeds as allow,assertFails as deny} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,serverTimestamp,collection,query,where,getDocs} from 'firebase/firestore';
import {readFileSync} from 'node:fs';
const env=await initializeTestEnvironment({projectId:'demo-paynprint',firestore:{host:'127.0.0.1',port:8080,rules:readFileSync('firestore.rules','utf8')}});
const db=(uid,verified=true)=>env.authenticatedContext(uid,{email:uid+'@example.com',email_verified:verified,firebase:{sign_in_provider:'google.com'}}).firestore();
const own=db('alice'),other=db('bob'),staff=db('manager'),anon=env.unauthenticatedContext().firestore(),bad=db('alice',false);
const one='pnpOrders/AAAAAAAAAAAAAAAAAAAA',two='pnpOrders/BBBBBBBBBBBBBBBBBBBB';
const u={owner:'alice',email:'alice@example.com',createdAt:serverTimestamp()};
const data={...u,state:'requested',pages:5,copies:2,paper:'A4',sides:'double',estimate:2000,upload:false};
try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async c=>setDoc(doc(c.firestore(),'pnpStaff/manager'),{active:true}));
 await deny(setDoc(doc(anon,one),data));
 await deny(setDoc(doc(bad,one),data));
 await deny(setDoc(doc(other,one),data));
 await deny(setDoc(doc(own,one),{...data,estimate:0}));
 await deny(setDoc(doc(own,one),{...data,state:'ready'}));
 await deny(setDoc(doc(own,one),{...data,admin:true}));
 await allow(setDoc(doc(own,one),data));
 await deny(setDoc(doc(own,'pnpStaff/alice'),{active:true}));
 await deny(getDoc(doc(other,one)));
 await deny(getDocs(collection(own,'pnpOrders')));
 await allow(getDocs(query(collection(own,'pnpOrders'),where('owner','==','alice'))));
 await allow(getDocs(collection(staff,'pnpOrders')));
 await deny(updateDoc(doc(own,one),{state:'accepted'}));
 await deny(updateDoc(doc(staff,one),{state:'ready'}));
 for(const state of ['accepted','ready','collected'])await allow(updateDoc(doc(staff,one),{state}));
 await deny(updateDoc(doc(own,one),{state:'cancelled'}));
 await allow(setDoc(doc(own,two),{...data,upload:true,state:'awaiting_file'}));
 await allow(updateDoc(doc(own,two),{state:'requested'}));
 await allow(updateDoc(doc(own,two),{state:'cancelled'}));
 await allow(setDoc(doc(own,'pnpFranchise/alice'),{...u,city:'Srisailam'}));
 await deny(getDoc(doc(other,'pnpFranchise/alice')));
 await allow(getDoc(doc(staff,'pnpFranchise/alice')));
 console.log('PASS: Firestore rules, isolation, totals, workflow, franchise access.');
}finally{await env.cleanup()}
