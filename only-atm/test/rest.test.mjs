import test from 'node:test';
import assert from 'node:assert/strict';
import {firestoreRest,encodeValue,decodeValue} from '../firestore-rest.mjs';
import {backendState,bootstrapBackend,backendTokenProvider,checkGoogleIdentity} from '../firebase-login.mjs';
const response=(body,status=200)=>new Response(JSON.stringify(body),{status});
test('REST adapter supports missing documents, transaction create, query, mask and rejects unrelated collections',async()=>{
  const requests=[];const base='projects/pay-n-print/databases/(default)/documents';
  const db=firestoreRest({projectId:'pay-n-print',token:async()=>'server-token',fetchImpl:async(url,opts)=>{
    const body=JSON.parse(opts.body);requests.push({url,body});
    assert.equal(opts.headers.Authorization,'Bearer server-token');
    if(url.endsWith(':batchGet'))return response(body.documents.map(missing=>({missing})));
    if(url.endsWith(':beginTransaction'))return response({transaction:'tx'});
    if(url.endsWith(':commit'))return response({writeResults:[]});
    if(url.endsWith(':runQuery'))return response([{document:{name:base+'/onlyAtmAccounts/abc',fields:{revision:{integerValue:'1'}}}}]);
    throw Error('unexpected '+url);
  }});
  const ref=db.collection('onlyAtmAccounts').doc('abc');
  assert.equal((await ref.get()).exists,false);
  await db.runTransaction(async tx=>{assert.equal((await tx.get(ref)).exists,false);await tx.get(db.collection('onlyAtmAccounts').doc('guard'));tx.create(ref,{shop:{active:true},revision:1});});
  assert.deepEqual(requests.at(-1).body.writes[0].currentDocument,{exists:false});
  assert.equal(requests.at(-1).body.transaction,undefined);
  assert.deepEqual(requests.at(-1).body.writes[1],{verify:base+'/onlyAtmAccounts/guard',currentDocument:{exists:false}});
  const rows=await db.collection('onlyAtmAccounts').where('shop.ownerEmail','==','owner@example.com').orderBy('__name__').startAfter('a').limit(51).get();
  assert.deepEqual(rows.docs[0].data(),{revision:1});
  assert.equal(requests.at(-1).body.structuredQuery.startAt.before,false);
  await db.getAll(ref,{fieldMask:['revision']});
  assert.deepEqual(requests.at(-1).body.mask,{fieldPaths:['revision']});
  assert.throws(()=>db.collection('unrelated'));
  assert.deepEqual(decodeValue(encodeValue({a:[1,true,null,'x']})),{a:[1,true,null,'x']});
});
const e={ATM_FIREBASE_AUTH_MODE:'restricted-login',ATM_FIREBASE_API_KEY:'test',ATM_FIREBASE_BACKEND_EMAIL:'internal@example.com',ATM_FIREBASE_BACKEND_PASSWORD:'x'.repeat(64),ATM_FIREBASE_BOOTSTRAP_UNTIL:'2000'};
test('fixed account bootstrap returns only UID; expires and cannot run in production',async()=>{
  const fetchImpl=async(url)=>url.includes('signInWithPassword')?response({error:{message:'INVALID_LOGIN_CREDENTIALS'}},400):response({localId:'backend123',email:e.ATM_FIREBASE_BACKEND_EMAIL,idToken:'secret',refreshToken:'secret'});
  assert.deepEqual(await bootstrapBackend(e,{fetchImpl,now:()=>1000}),{state:'account_ready',uid:'backend123'});
  await assert.rejects(bootstrapBackend(e,{fetchImpl,now:()=>2001}));
  await assert.rejects(bootstrapBackend({...e,VERCEL_ENV:'production'},{fetchImpl,now:()=>1000}));
});
test('backend token cache is pinned to exact configured UID; owner auth rejects password sign-in',async()=>{
  const env={...e,ATM_FIREBASE_BACKEND_UID:'backend123'};let calls=0;
  assert.equal(backendState(env),'configured');
  const token=backendTokenProvider(env,{fetchImpl:async()=>{calls++;return response({localId:'backend123',email:e.ATM_FIREBASE_BACKEND_EMAIL,idToken:'secret',expiresIn:'3600'});}});
  assert.equal(await token(),'secret');assert.equal(await token(),'secret');assert.equal(calls,1);
  const bad=backendTokenProvider(env,{fetchImpl:async()=>response({localId:'other',email:e.ATM_FIREBASE_BACKEND_EMAIL,idToken:'secret',expiresIn:'3600'})});
  await assert.rejects(bad());
  await assert.rejects(checkGoogleIdentity('x',{uid:'backend123',email:e.ATM_FIREBASE_BACKEND_EMAIL,email_verified:true,firebase:{sign_in_provider:'password'}},'token'));
  const google={uid:'owner',email:'owner@example.com',email_verified:true,auth_time:2000,firebase:{sign_in_provider:'google.com'}};
  const lookup=async()=>response({users:[{localId:'owner',email:google.email,emailVerified:true,validSince:'1000'}]});
  assert.deepEqual(await checkGoogleIdentity('x',google,'token',{fetchImpl:lookup}),{uid:'owner',email:google.email});
});
