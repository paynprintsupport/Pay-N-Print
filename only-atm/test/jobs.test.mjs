import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {database} from './db-fixture.mjs';
import {jobStore} from '../job-store.mjs';
import {kioskStore} from '../firestore.mjs';
import {createJobs} from '../jobs.mjs';
import {razorpay} from '../gateway.mjs';
import {sign,verifyToken} from '../tokens.mjs';

const key='test-only-conversion-key-not-for-production-0000';
async function setup(relay){
  const db=database(),store=jobStore(db),kiosks=kioskStore(db);
  let now=1000000000000, next=1, payment=null, calls=0;
  const kioskId=randomUUID(), viewer={admin:false,email:'owner@example.test'};
  await kiosks.createShopAndKiosk({shop:{id:randomUUID(),active:true,ownerEmail:viewer.email,createdBy:'admin'},kiosk:{id:kioskId,active:true,ratesPaise:{bw:200,colour:1000}},requestId:randomUUID(),requestData:'sample'});
  const gateway={keyId:'rzp_test_sample',async create(){calls++;return 'order_'+next++;},async captured(job){return payment?.order_id===job.gatewayId?payment:null;},verifyCallback(){return true;}};
  const service=createJobs({store,gateway,conversionOrigin:'https://convert.example.test',conversionKey:key,relay,now:()=>now});
  const pair=await service.pair({kioskId,viewer});
  const agent={kioskId,machineSecret:pair.machineSecret};
  await service.poll({...agent,ready:true,colour:true,relayReady:!!relay});
  async function create(count=1){
    const session=await service.create({kioskId,count,inputFiles:Array.from({length:count},()=>({name:'sample.pdf',size:3}))});
    const auth={kioskId,jobId:session.id,accessToken:session.accessToken};
    const makeProof=(index,pages=2,add={})=>sign({type:'proof',jobId:session.id,fileId:session.uploads[index].fileId,name:'sample.pdf',pages,sha256:'a'.repeat(64),exp:now+600000,...add},key);
    return {session,auth,makeProof};
  }
  const pay=id=>{payment={id:'pay_TEST',order_id:id,status:'captured',amount:400,currency:'INR',method:'upi'};};
  return {service,store,agent,viewer,kioskId,create,pay,advance:n=>now+=n,calls:()=>calls};
}

test('signed conversion ticket, exact server-side quote and trusted page count',async()=>{
  const {service,create}=await setup();
  const {session,auth,makeProof}=await create(2);
  assert.equal(verifyToken(session.uploads[0].ticket,key,'upload',1000000000000).jobId,session.id);
  await assert.rejects(service.quote({...auth,files:[{proof:makeProof(0,51),copies:1,mode:'bw'},{proof:makeProof(1),copies:1,mode:'bw'}]}),/Invalid converted/);
  await assert.rejects(service.quote({...auth,files:[{proof:makeProof(0,2),copies:1,mode:'bw'},{proof:makeProof(0,3),copies:1,mode:'colour'}]}),/Invalid converted/);
  await assert.rejects(service.quote({...auth,files:[{proof:makeProof(0,2)+'x',copies:1,mode:'bw'},{proof:makeProof(1),copies:1,mode:'bw'}]}),/invalid or expired/i);
  const quoted=await service.quote({...auth,amountPaise:1,files:[{proof:makeProof(0,50),copies:2,mode:'bw'},{proof:makeProof(1,3),copies:1,mode:'colour'}]});
  assert.equal(quoted.amountPaise,23000);assert.equal(quoted.totalSheets,103);
  await assert.rejects(service.state({...auth,accessToken:'wrong'}),/Order unavailable/);
});
test('unpaid cannot print, concurrent checkout creates one gateway order, and captured payment dispatches exactly once',async()=>{
  const {service,agent,create,pay,calls}=await setup();
  const {auth,makeProof}=await create();
  await service.quote({...auth,files:[{proof:makeProof(0),copies:1,mode:'bw'}]});
  const responses=await Promise.allSettled([service.checkout(auth),service.checkout(auth)]);
  assert.equal(calls(),1);
  const opened=responses.find(r=>r.status==='fulfilled').value;
  assert.equal(opened.amountPaise,400);
  assert.equal((await service.checkout(auth)).gatewayId,opened.gatewayId);
  assert.equal((await service.poll({...agent,ready:true,colour:true})).job,undefined);
  assert.equal((await service.state(auth)).status,'awaiting_payment');
  pay(opened.gatewayId);
  const claimed=await Promise.all([service.poll({...agent,ready:true,colour:true}),service.poll({...agent,ready:true,colour:true})]);
  const jobs=claimed.filter(r=>r.job);
  assert.equal(jobs.length,1);
  const j=jobs[0].job;
  assert.equal(verifyToken(j.files[0].downloadToken,key,'download',1000000000000).jobId,j.id);
  assert.equal((await service.state(auth)).status,'printing');
  await assert.rejects(service.event({...agent,jobId:j.id,claimId:j.claimId,status:'completed',printedSheets:1}),/All sheets/);
  await service.event({...agent,jobId:j.id,claimId:j.claimId,status:'printing',printedSheets:1});
  await service.event({...agent,jobId:j.id,claimId:j.claimId,status:'completed',printedSheets:2});
  assert.equal((await service.state(auth)).status,'completed');
  assert.equal((await service.poll({...agent,ready:true,colour:true})).job,undefined);
});
test('offline and wrong machine block checkout or printing; print-review prevents further claim',async()=>{
  const {service,agent,create,pay,advance,viewer}=await setup();
  const {auth,makeProof}=await create();
  await service.quote({...auth,files:[{proof:makeProof(0),copies:1,mode:'bw'}]});
  advance(50000);
  await assert.rejects(service.checkout(auth),/not ready/);
  await assert.rejects(service.poll({...agent,machineSecret:'wrong',ready:true,colour:true}),/not paired/);
  await service.poll({...agent,ready:true,colour:true});
  const opened=await service.checkout(auth);pay(opened.gatewayId);
  const {job}=await service.poll({...agent,ready:true,colour:true});
  await service.event({...agent,jobId:job.id,claimId:job.claimId,status:'print_review',printedSheets:0});
  assert.equal((await service.state(auth)).status,'print_review');
  assert.equal((await service.stationStatus({kioskId:agent.kioskId,viewer})).online,false);
  assert.equal((await service.poll({...agent,ready:true,colour:true})).job,undefined);
  await service.release({kioskId:agent.kioskId,viewer});
  assert.equal((await service.poll({...agent,ready:true,colour:true})).job,undefined);
});
test('Razorpay verification rejects wrong amount, method, order, currency, uncaptured payment and forged signature',async()=>{
  const base={id:'pay_abcd',status:'captured',captured:true,refund_status:null,amount_refunded:0,order_id:'order_abcd',amount:200,currency:'INR',method:'upi'};
  let items=[];
  const gateway=razorpay({keyId:'rzp_test_x',keySecret:'test-secret',fetchImpl:async()=>({ok:true,json:async()=>({items})})});
  const order={gatewayId:'order_abcd',amountPaise:200};
  for(const patch of [{amount:199},{status:'authorized'},{order_id:'order_other'},{currency:'USD'},{method:'card'},{captured:false},{refund_status:'partial',amount_refunded:100},{amount_refunded:200},{amount_refunded:undefined},{refund_status:undefined}]){
    items=[{...base,...patch}];assert.equal(await gateway.captured(order),undefined);
  }
  items=[base];assert.equal((await gateway.captured(order)).id,base.id);
  const callback={razorpay_order_id:order.gatewayId,razorpay_payment_id:base.id,razorpay_signature:'bad'};
  assert.equal(gateway.verifyCallback(order,callback),false);
  callback.razorpay_signature=createHmac('sha256','test-secret').update(order.gatewayId+'|'+base.id).digest('hex');
  assert.equal(gateway.verifyCallback(order,callback),true);
});

test('expired checkout leaves active queue; later captured payment is restored via webhook',async()=>{
  const {service,agent,create,pay,advance,viewer}=await setup();
  const {auth,makeProof}=await create();
  await service.quote({...auth,files:[{proof:makeProof(0),copies:1,mode:'bw'}]});
  const opened=await service.checkout(auth);
  advance(31*60000);
  assert.equal((await service.state(auth)).status,'payment_expired');
  assert.equal((await service.stationStatus({kioskId:agent.kioskId,viewer})).pending,0);
  pay(opened.gatewayId);
  await service.webhook({jobId:auth.jobId,gatewayId:opened.gatewayId});
  assert.equal((await service.state(auth)).status,'queued');
  const claimed=await service.poll({...agent,ready:true,colour:true});
  assert.ok(claimed.job);
});
test('raw webhook signature validation rejects tampering',async()=>{
  const {parseWebhook}=await import('../webhook.mjs');
  const raw=Buffer.from(JSON.stringify({event:'order.paid',payload:{order:{entity:{id:'order_abc',receipt:randomUUID()}}}}));
  const sig=createHmac('sha256','webhook_test').update(raw).digest('hex');
  assert.equal(parseWebhook(raw,sig,'webhook_test').gatewayId,'order_abc');
  assert.throws(()=>parseWebhook(Buffer.concat([raw,Buffer.from(' ')]),sig,'webhook_test'),/Invalid webhook/);
});

test('VPS-free pilot: complete authenticated upload, trusted pages, no unpaid print, exact payment dispatch',async()=>{
  const chunks=new Map();
  const k=(jobId,f,i)=>[jobId,f.fileId,i].join(':');
  const relay={
    async put(jobId,f,i,b){chunks.set(k(jobId,f,i),b)},
    async verify(j){return j.inputFiles.every(f=>chunks.has(k(j.id,f,0)))},
    async get(jobId,f,i){return chunks.get(k(jobId,f,i))},
    async remove(j){for(const f of j.inputFiles)for(let i=0;i<f.chunks;i++)chunks.delete(k(j.id,f,i))}
  };
  const {agent,create,service,pay,kioskId}=await setup(relay);
  const {auth,session}=await create(),fileId=session.uploads[0].fileId;
  const poll=()=>service.poll({...agent,ready:true,colour:true,relayReady:true});
  assert.equal(session.transport,'relay');
  await assert.rejects(service.create({kioskId,count:1,inputFiles:[{name:'x.exe',size:3}]}),/Unsupported/);
  await assert.rejects(service.create({kioskId,count:1,inputFiles:[{name:'x.pdf',size:11*1024*1024}]}),/10 MB/);
  await assert.rejects(service.relayFinish(auth),/missing/);
  await assert.rejects(service.checkout(auth),/not ready/);
  assert.equal((await poll()).job,undefined);
  await assert.rejects(service.relayChunk({...auth,fileId,index:0,data:'eA=='}),/size|chunk/);
  await service.relayChunk({...auth,fileId,index:0,data:'YWJj'});
  await service.relayFinish(auth);
  assert.equal((await service.state(auth)).status,'processing');
  const {prepare}=await poll();assert.equal(prepare.id,auth.jobId);
  const pa={...agent,jobId:prepare.id,claimId:prepare.claimId};
  await assert.rejects(service.relayRead({...pa,machineSecret:'wrong',fileId,index:0}),/not paired/);
  assert.equal((await service.relayRead({...pa,fileId,index:0})).data,'YWJj');
  await assert.rejects(service.relayResult({...pa,files:[{fileId,pages:51,sha256:'a'.repeat(64)}]}),/Invalid conversion/);
  await service.relayResult({...pa,files:[{fileId,pages:2,sha256:'a'.repeat(64)}]});
  assert.equal(chunks.size,0);assert.equal((await service.state(auth)).status,'prepared');
  const quote=await service.quote({...auth,files:[{fileId,pages:1,copies:1,mode:'bw'}]});
  assert.equal(quote.amountPaise,400);
  const check=await service.checkout(auth);
  assert.equal((await poll()).job,undefined);
  pay(check.gatewayId);
  const {job}=await poll();assert.equal(job.transport,'relay');assert.equal(job.files[0].pages,2);
  await service.event({...agent,jobId:job.id,claimId:job.claimId,status:'completed',printedSheets:2});
  assert.equal((await service.state(auth)).status,'completed');assert.equal((await poll()).job,undefined);
});
test('encrypted relay chunk is bound to its job, file, and index; tampering rejected',async()=>{
  const {encodeChunk,decodeChunk}=await import('../relay.mjs');
  const key=Buffer.alloc(32,42),original=Buffer.from('sample document');
  const record=encodeChunk(key,'j','f',0,original);
  assert.notEqual(record.ciphertext,original.toString('base64'));
  assert.deepEqual(decodeChunk(key,'j','f',0,record),original);
  assert.throws(()=>decodeChunk(key,'j','f',1,record));
  assert.throws(()=>decodeChunk(key,'j','f',0,{...record,tag:Buffer.alloc(16).toString('base64')}));
});

test('reopening an existing checkout rechecks printer readiness and reuses the same order after recovery',async()=>{
  const {service,agent,create,advance,calls}=await setup();
  const {auth,makeProof}=await create();
  await service.quote({...auth,files:[{proof:makeProof(0),copies:1,mode:'bw'}]});
  const opened=await service.checkout(auth);advance(50000);
  await assert.rejects(service.checkout(auth),/not ready/);
  assert.equal(calls(),1);
  await service.poll({...agent,ready:true,colour:true});
  assert.equal((await service.checkout(auth)).gatewayId,opened.gatewayId);
  assert.equal(calls(),1);
});
test('duplicate paid webhook cannot create two print claims or reopen a completed job',async()=>{
  const {service,agent,create,pay}=await setup();
  const {auth,makeProof}=await create();
  await service.quote({...auth,files:[{proof:makeProof(0),copies:1,mode:'bw'}]});
  const opened=await service.checkout(auth);
  const event={jobId:auth.jobId,gatewayId:opened.gatewayId};
  await assert.rejects(service.webhook(event),/not settled/);
  assert.equal((await service.poll({...agent,ready:true,colour:true})).job,undefined);
  pay(opened.gatewayId);
  assert.deepEqual(await Promise.all([service.webhook(event),service.webhook(event)]),[{accepted:true},{accepted:true}]);
  const claims=await Promise.all([service.poll({...agent,ready:true,colour:true}),service.poll({...agent,ready:true,colour:true})]);
  assert.equal(claims.filter(x=>x.job).length,1);
  const claimed=claims.find(x=>x.job).job;
  await service.event({...agent,jobId:claimed.id,claimId:claimed.claimId,status:'completed',printedSheets:2});
  assert.deepEqual(await service.webhook(event),{accepted:true});
  assert.equal((await service.state(auth)).status,'completed');
  assert.equal((await service.poll({...agent,ready:true,colour:true})).job,undefined);
  const next=await create();assert.notEqual(next.auth.jobId,auth.jobId);
  assert.equal((await service.poll({...agent,ready:true,colour:true})).job,undefined);
});

test('machine probe authenticates without mutating readiness or claiming a print job',async()=>{
  const {service,agent,viewer,kioskId}=await setup();
  const before=await service.stationStatus({kioskId,viewer});
  assert.deepEqual(await service.probe(agent),{paired:true,pilot:true,version:'2.3.4-agent-gateway'});
  await assert.rejects(service.probe({...agent,machineSecret:'A'.repeat(43)}),/not paired/);
  await assert.rejects(service.probe({kioskId:randomUUID(),machineSecret:'A'.repeat(43)}),/not paired/);
  assert.deepEqual(await service.stationStatus({kioskId,viewer}),before);
});
