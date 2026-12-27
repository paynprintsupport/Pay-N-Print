import { shopService,ShopError } from '../server/shop-service.mjs';
import { createHash,randomBytes } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
const secret=()=>randomBytes(32).toString('hex').toUpperCase();
const password=secret();
const code=secret();
const setup={action:'adminSetup',password,code};
const register={action:'register',name:'Sample',agree:true,password};
const publish={action:'publish',slug:'sri-print',rate:350,revision:1};
const order={action:'order',slug:publish.slug,rate:350,ref:'PN-123456789ABC',pages:3,copies:2,sides:'double',token:secret()};
function fixture(){
  let now=Date.parse('2026-12-27T18:20:00Z');
  const records=new Map(),files=new Map();
  const store={
    read:async id=>structuredClone(records.get(id)),
    async write(record,tag){
      if(records.get(record.id)?.tag!==tag)throw new ShopError('changed',409);
      records.set(record.id,{record:structuredClone(record),tag:(tag||0)+1});
    },
    ids:async()=>({ids:[...records.keys()]}),
    saveFile:async(id,k,b)=>files.set(id+k,b),
    file:async(id,k)=>files.get(id+k)?.toString('base64'),
  };
  const run=shopService(store,()=>now,createHash('sha256').update(code).digest('hex'));
  return {run,advance:ms=>now+=ms,records};
}
test('one owner only, shops cannot list accounts, owner rotation invalidates sessions',async()=>{
  const {run,advance}=fixture();
  await assert.rejects(run({...setup,code:secret()}),/login/);
  const race=await Promise.allSettled([run(setup),run(setup)]);
  assert.equal(race.filter(a=>a.status==='fulfilled').length,1);
  const admin=race.find(a=>a.status==='fulfilled').value.session;
  await assert.rejects(run(setup),/login/);
  const shop=await run(register);
  const list={action:'adminList'};
  await assert.rejects(run(list,shop.session),/expired/);
  await assert.rejects(run({action:'list'},admin),/expired/);
  assert.equal((await run(list,admin)).data.shops.length,1);
  const next=secret();
  const login=await run({action:'adminPassword',current:password,password:next},admin);
  await assert.rejects(run(list,admin),/expired/);
  await run({action:'adminLogout'},login.session);
  await assert.rejects(run(list,login.session),/expired/);
  await assert.rejects(run({action:'adminLogin',password}),/login/);
  const fresh=await run({action:'adminLogin',password:next});
  advance(3600000);
  await assert.rejects(run(list,fresh.session),/expired/);
});
test('public aliases, encrypted pass access, idempotent submission, receipts and restricted station key',async()=>{
  const {run,advance}=fixture();
  const a=await run(register),b=await run(register);
  const id=a.data.id, ref=order.ref;
  const owner=(await run(setup)).session;
  await assert.rejects(run({...publish,id,slug:'admin'},a.session),/details/);
  await run({...publish,id},a.session);
  await assert.rejects(run({...publish,id:b.data.id},b.session),/taken/);
  await assert.rejects(run({...order,rate:200}),/changed/);
  const file=Buffer.concat([Buffer.from('PNP2'),Buffer.from(ref.slice(3),'hex'),randomBytes(90)]).toString('base64');
  await assert.rejects(run({...order,file:'invalid'}),/details/);
  const j=(await run({...order,file})).data.job;
  assert.equal(j.amount,2100);assert.equal(j.sheets,4);
  assert.deepEqual((await run(order)).data.job,j);
  const download={action:'download',ref,id,revision:3};
  await assert.rejects(run(download,b.session),/changed/);
  assert.equal((await run(download,a.session)).data.file,file);
  const {data:{link}}=await run({id,action:'pair',revision:3},a.session);
  const device={action:'stationJobs',link};
  assert.equal((await run(device)).data.jobs.length,1);
  for(const data of [(await run({action:'adminDetail',id},owner)).data,(await run({action:'list'},a.session)).data,(await run(device)).data]){
    assert.doesNotMatch(JSON.stringify(data),/fileKey|verifier|salt|sessions|tracking|device/);
    assert.ok(!JSON.stringify(data).includes(order.token));
  }
  await run({action:'unpair',id,revision:4},a.session);
  await assert.rejects(run(device),/expired/);
  await run({id,action:'receipt',ref,method:'cash',revision:5},a.session);
  await assert.rejects(run({...order,action:'cancel'}),/changed/);
  await run({id,action:'receipt',ref,method:'refunded',revision:6},a.session);
  const x=(await run({action:'adminDetail',id},owner)).data;
  assert.equal(x.received,0);assert.equal(x.refunded,2100);
  advance(86400000);
  const second=await run({action:'login',id,password});
  await assert.rejects(run({...download,revision:7},second.session),/unknown/);
});
test('tracking, cancellation, price snapshot, paused accounts and expiry at IST midnight',async()=>{
  const {run,advance}=fixture();
  const admin=(await run(setup)).session,a=await run(register),id=a.data.id;
  await run({...publish,id},a.session);
  await run(order);
  const track={...order,action:'track'};
  await assert.rejects(run({...track,token:secret()}),/unknown/);
  await assert.rejects(run({...track,slug:'elsewhere'}),/unknown/);
  const change={action:'adminUpdate',id,revision:3,paused:true,plan:'Annual',rate:500,fee:90000,expiry:'2026-12-27'};
  await assert.rejects(run({...change,expiry:'2026-02-31'},admin),/details/);
  const detail=await run(change,admin);
  assert.equal(detail.data.history.length,1);
  assert.equal((await run(track)).data.job.amount,2100);
  await assert.rejects(run({action:'list'},a.session),/expired/);
  await assert.rejects(run({...order,ref:'PN-AAAAAAAAAAAA'}),/paused/);
  assert.equal((await run({...track,action:'cancel'})).data.job.status,'cancelled');
  await assert.rejects(run({...change,paused:false},admin),/changed/);
  await run({...change,paused:false,revision:5},admin);
  const profile={action:'profile',slug:order.slug};
  assert.equal((await run(profile)).data.open,true);
  advance(600000);
  assert.equal((await run(profile)).data.open,false);
  await assert.rejects(run({action:'login',id,password}),/paused/);
});
test('agent is opt-in, expires safely, restricts duplex and never reprices an existing order',async()=>{
  const {run,advance}=fixture();
  const {session,data:{id}}=await run(register);
  const publishBody={...publish,id,requireAgent:true,duplexRate:475,oddSingle:false,tagline:'My print shop',theme:'teal'};
  const edit=(action,revision,fields={})=>run({action,revision,id,...fields},session);
  const profile=async()=>(await run({action:'profile',slug:order.slug})).data;
  await assert.rejects(run({...publishBody,tagline:'<x>'},session),/details/);
  await run(publishBody,session);
  assert.equal((await profile()).open,false);
  const basic=(await edit('pair',2)).data.link;
  const pulse={action:'stationPulse',state:'ready',duplex:false};
  await assert.rejects(run({...pulse,link:basic}),/expired/);
  const link=(await edit('pair',3,{agent:true})).data.link;
  await run({...pulse,link});
  assert.deepEqual(await profile(),{slug:order.slug,duplexRate:475,oddSingle:false,maxCopies:3,maxSides:10,rate:350,name:register.name,tagline:'My print shop',theme:'teal',open:true,duplex:false});
  const request={...order,duplexRate:475};
  await assert.rejects(run(request),/paused/);
  await run({...pulse,link,duplex:true});
  await assert.rejects(run(order),/changed/);
  const file=Buffer.concat([Buffer.from('PNP2'),Buffer.from(order.ref.slice(3),'hex'),randomBytes(128)]).toString('base64');
  const created=await run({...request,file});
  assert.equal(created.data.job.amount,1900);
  const download={action:'stationFile',link,ref:order.ref};
  assert.equal((await run(download)).data.file,file);
  await assert.rejects(run({...download,link:basic}),/expired/);
  advance(150000);assert.equal((await profile()).open,false);
  await run({...pulse,link,duplex:true});assert.equal((await profile()).open,true);
  await run({...pulse,link,state:'offline'});assert.equal((await profile()).open,false);
  await edit('move',5,{ref:order.ref,next:'printing'});
  await assert.rejects(run(download),/unknown/);
  await run({...publishBody,revision:6,duplexRate:500,accepting:false},session);
  assert.equal((await run({...order,action:'track'})).data.job.amount,1900);
  await run({...pulse,link,duplex:true});assert.equal((await profile()).open,false);
  await edit('unpair',7);await assert.rejects(run({...pulse,link}),/expired/);
});
test('staff can process the active queue but cannot change access or see staff, reports or keys',async()=>{
  const {run}=fixture();const a=await run(register),id=a.data.id;
  const owner=(action,revision,fields={})=>run({id,action,revision,...fields},a.session);
  const pwd=secret();
  const add=await owner('teamAdd',1,{name:'Counter A',password:pwd});
  const member=add.data.team[0].id;
  assert.deepEqual(Object.keys(add.data.team[0]).sort(),['id','name']);
  const login={action:'login',id:id+'-'+member,password:pwd};
  const staff=await run(login);
  const send=(action,revision,fields={})=>run({id,action,revision,...fields},staff.session);
  assert.equal(staff.data.member,member);
  for(const k of ['team','plan','fee','agent','sessions','history'])assert.ok(!(k in staff.data));
  for(const act of ['pair','teamAdd','teamRemove','publish','unpair'])await assert.rejects(send(act,2),/restricted/);
  await send('add',2,{pages:1,copies:1,sides:'single',ref:order.ref});
  await send('receipt',3,{ref:order.ref,method:'cash'});
  await assert.rejects(send('receipt',4,{ref:order.ref,method:'refunded'}),/restricted/);
  await assert.rejects(send('move',4,{ref:order.ref,next:'cancelled'}),/restricted/);
  const data=(await owner('list')).data;
  assert.ok(data.jobs[0].confirmedBy.includes('Counter A'));
  await owner('teamRemove',4,{member});
  await assert.rejects(send('list'),/expired/);await assert.rejects(run(login),/login/);
});
test('odd-page pricing, copies, limits and updated quotes are enforced by the shop',async()=>{
  const {run}=fixture();const a=await run(register);
  const account={...publish,id:a.data.id,duplexRate:475,maxCopies:2,maxSides:6,oddSingle:true};
  await assert.rejects(run({...account,maxSides:11},a.session),/details/);
  await run(account,a.session);
  const valid={...order,duplexRate:475,oddSingle:true};
  await assert.rejects(run({...valid,oddSingle:false}),/changed/);
  await assert.rejects(run({...valid,copies:3,pages:1}),/limit/);
  await assert.rejects(run({...valid,pages:4}),/limit/);
  const {data:{job}}=await run(valid);
  assert.equal(job.amount,1650);assert.equal(job.sheets,4);
});
