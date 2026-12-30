import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {sqliteStore} from './sqlite.mjs';import {jobStore} from '../only-atm/job-store.mjs';import {kioskStore} from '../only-atm/firestore.mjs';
import {relayStore} from '../only-atm/relay.mjs';
test('SQLite persistence, atomic rollback and serialized concurrent claims',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pnp-db-')),file=join(dir,'db.sqlite');let db=sqliteStore(file);
 try{
  const ref=db.collection('onlyAtmJobs').doc('job-1');
  await db.runTransaction(t=>t.create(ref,{count:0}));
  await assert.rejects(db.runTransaction(t=>{t.set(ref,{count:900});t.create(ref,{count:0})}));
  await Promise.all(Array.from({length:20},()=>db.runTransaction(async t=>{const d=(await t.get(ref)).data();t.set(ref,{count:d.count+1})})));
  assert.equal((await ref.get()).data().count,20);
  await db.close();db=sqliteStore(file);
  assert.equal((await db.collection('onlyAtmJobs').doc('job-1').get()).data().count,20);
  assert.throws(()=>db.collection('secret'));assert.throws(()=>db.collection('onlyAtmJobs').doc('../secret'));
 }finally{await db.close();rmSync(dir,{recursive:true,force:true})}
});
test('owner isolation, idempotent provisioning and current station lock use actual SQLite',async()=>{
 const db=sqliteStore(':memory:'),store=kioskStore(db),jobs=jobStore(db);
 try{
  const shop={createdBy:'admin',ownerEmail:'a@example.com',active:true},kiosk={id:'kiosk1',active:true};
  const args={shop,kiosk,requestId:'request-1',requestData:'same'};
  assert.deepEqual(await store.createShopAndKiosk(args),await store.createShopAndKiosk(args));
  assert.equal((await store.list({admin:false,email:'b@example.com'})).records.length,0);
  assert.equal((await store.list({admin:false,email:'a@example.com'})).records.length,1);
  const claims=await Promise.all(Array.from({length:12},(_,i)=>jobs.atomic('kiosk1','job1',({station})=>{
   if(station.current)return {value:false};station.current='claim-'+i;return {station,value:true};
  })));
  assert.equal(claims.filter(Boolean).length,1);
 }finally{await db.close()}
});
test('encrypted relay write, size-only read and batch deletion on SQLite',async()=>{
 const db=sqliteStore(':memory:');try{
 const r=relayStore(db,'ab'.repeat(32)),now=Date.now(),f={fileId:'f1',size:4,chunks:1},job={id:'j1',transport:'relay',status:'uploading',uploadUntil:now+10000,inputFiles:[f]};
 await db.runTransaction(t=>t.create(db.collection('onlyAtmJobs').doc(job.id),job));
 const sample=Buffer.from('test');await r.put(job.id,f,0,sample);await r.put(job.id,f,0,sample);
 assert.equal(await r.verify(job),true);assert.deepEqual(await r.get(job.id,f,0),sample);
 await assert.rejects(r.put(job.id,f,0,Buffer.from('bad!')));await r.remove(job);assert.equal(await r.verify(job),false);
 }finally{await db.close()}
});
