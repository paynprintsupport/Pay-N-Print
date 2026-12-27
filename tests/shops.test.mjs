import test from 'node:test';
import assert from 'node:assert/strict';
import {shopService,ShopError} from '../server/shop-service.mjs';
import {validateFiles,formats} from '../station/ui/formats.mjs';

function backend(){
  const records=new Map();
  let now=100000;
  const store={
    async read(id){return structuredClone(records.get(id));},
    async write(record,tag){
      if(records.get(record.id)?.tag!==tag)throw new ShopError('changed',409);
      records.set(record.id,{record:structuredClone(record),tag:(tag||0)+1});
    },
  };
  return {run:shopService(store,()=>now), advance:ms=>now+=ms, records};
}
const create={action:'register',name:'Test store',password:'example only test',agree:true};
const add={action:'add',pages:5,copies:2,sides:'double',revision:1};
test('shop registration requires consent, name and a password',async()=>{
  const {run}=backend();
  for(const fields of [{agree:false},{name:'  '},{name:'<test>'},{password:'short'}])
    await assert.rejects(run({...create,...fields}),ShopError);
});
test('two shops stay separate, login from a second device and logout',async()=>{
  const {run,advance,records}=backend();
  const a=await run(create),b=await run({...create,name:'రెండవ షాపు'});
  const id=a.data.id;
  assert.notEqual(id,b.data.id);
  assert.ok(!JSON.stringify(records.get(id)).includes(create.password));
  assert.deepEqual(Object.keys(a.data).sort(),['accepting','agent','colorRate','created','duplexRate','expiry','fee','id','jobs','maxCopies','maxSides','name','oddSingle','paused','plan','rate','releaseUntil','requireAgent','revision','slug','strict','tagline','team','theme']);
  await assert.rejects(run({action:'list',id},b.session),/changed/);
  await assert.rejects(run({...add,id},b.session),/changed/);
  await assert.rejects(run({action:'list'},id+'.'+b.session.split('.')[1]),/expired/);
  const result=await run({...add,id,file:'not expected',code:'ignore',amount:0},a.session);
  const job=result.data.jobs[0];
  assert.equal(job.sheets,6);assert.equal(job.amount,2000);
  assert.ok(!('code' in job || 'file' in job));
  assert.deepEqual((await run({action:'list'},b.session)).data.jobs,[]);
  const credentials={action:'login',password:create.password,id:id.toLowerCase()};
  await assert.rejects(run({...credentials,password:'incorrect example'}),/login/);
  const c=await run(credentials);
  assert.deepEqual(c.data.jobs,[job]);
  await run({action:'logout',id},a.session);
  await assert.rejects(run({action:'list'},a.session),/expired/);
  assert.deepEqual((await run({action:'list'},c.session)).data.jobs,[job]);
  advance(8*3600*1000);
  await assert.rejects(run({action:'list'},c.session),/expired/);
});
test('validate settings, reject repeated pass and stale or skipped state changes',async()=>{
  const {run}=backend();
  const {data:{id},session}=await run(create);
  const send=body=>run({id,...body},session);
  await assert.rejects(send({...add,pages:1.7}),/details/);
  const ref='PN-12345678ABCD';
  await send({...add,ref});
  await assert.rejects(send({...add,ref,revision:2}),/duplicate/);
  await assert.rejects(send({action:'move',ref,revision:2,next:'ready'}),/changed/);
  await assert.rejects(send({action:'move',ref,revision:1,next:'printing'}),/changed/);
  let revision=2;
  for(const next of ['printing','ready','collected']){
    const {data}=await send({action:'move',ref,revision:revision++,next});
    assert.equal(data.jobs[0].status,next);
  }
  await assert.rejects(send({action:'move',ref,revision,next:'cancelled'}),/changed/);
  const writes=await Promise.allSettled([send({...add,revision}),send({...add,revision})]);
  assert.equal(writes.filter(x=>x.status==='fulfilled').length,1);
});
test('supported lists, extensions and combined size limits',()=>{
  validateFiles([{name:'test.JpG',size:10},{name:'sample.PNG',size:1}]);
  for(const type of formats)validateFiles([{name:'file.'+type,size:50}]);
  for(const name of ['test.exe','bad.svg','a.jpg.html'])assert.throws(()=>validateFiles([{name,size:1}]));
  assert.throws(()=>validateFiles(Array(11).fill({name:'x.png',size:10})));
  assert.throws(()=>validateFiles(Array(6).fill({name:'x.pdf',size:2*1024*1024})));
});
