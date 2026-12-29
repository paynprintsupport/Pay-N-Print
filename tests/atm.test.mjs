import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {atmService,ATMError} from '../server/atm-service.mjs';
const device='a'.repeat(64),gate='b'.repeat(64),client='c'.repeat(64);
const publicKey=Buffer.alloc(294).toString('base64');
const order={pages:1,copies:2,amount:400,wrapped:Buffer.alloc(256).toString('base64')};
function fixture(){
 let time=1700000000000;
 const map=new Map(),frames=new Map();
 const store={
  async read(id){return structuredClone(map.get(id))},
  async write(id,data,etag){
   if((map.get(id)?.etag??null)!==etag)throw new ATMError(409);
   map.set(id,{data:structuredClone(data),etag:(etag||0)+1});
  },
  async download(id,i){return frames.get(id+i)},
  async upload(id,i,data){if(frames.has(id+i))throw new ATMError(409);frames.set(id+i,data)},
  async purge(id){for(let i=0;i<5;i++)frames.delete(id+i)}
 };
 const service=atmService(store,createHash('sha256').update(device).digest('hex'),()=>time);
 const pc=(action,extra={})=>service({action,gate,...extra},device);
 const phone=(action,extra={})=>service({action,gate,client,...extra});
 const open=()=>pc('open',{publicKey,until:time+300000});
 async function ready(){await open();await phone('claim');await pc('ack')}
 return {open,ready,phone,pc,frames,tick:n=>time+=n,now:()=>time};
}
test('device activation, one customer per QR and an explicit PC acknowledgement',async()=>{
 const {open,phone,pc}=fixture();
 await assert.rejects(phone('open'),{status:403});
 await assert.rejects(phone('claim'),{status:410});
 await open();
 const both=await Promise.allSettled([phone('claim'),phone('claim',{client:'e'.repeat(64)})]);
 assert.equal(both.filter(x=>x.status==='fulfilled').length,1);
 assert.equal((await phone('status')).state,'waiting');
 await assert.rejects(phone('submit',order),{status:409});
 await pc('ack');
 assert.equal((await phone('status')).publicKey,publicKey);
 await assert.rejects(phone('status',{client:'e'.repeat(64)}),{status:409});
 await assert.rejects(phone('report',{view:{state:'cleared'}}),{status:403});
});
test('only the quoted number of A4 sheets can be submitted and no link can be injected',async()=>{
 const {ready,phone,pc}=fixture();await ready();
 for(const change of [{copies:0},{amount:1},{copies:4,amount:800},{pages:4,amount:1600},{pages:6,copies:1,amount:1200}]){
  await assert.rejects(phone('submit',{...order,...change}),{status:400});
 }
 await phone('submit',{...order,checkout:'https://example.org',state:'cleared'});
 assert.deepEqual((await pc('poll')).order,order);
 assert.equal((await phone('status')).state,'creating');
 await assert.rejects(pc('report',{view:{state:'payment',checkout:'https://example.org'}}),{status:400});
});
test('ciphertext is private, removed after receipt, and an offline station hides checkout',async()=>{
 const {ready,phone,pc,frames,tick,now}=fixture();await ready();
 const data=Buffer.alloc(1811236,1).toString('base64');
 await phone('page',{i:0,data});
 await assert.rejects(phone('page',{i:0,data}),{status:409});
 await phone('submit',order);
 await assert.rejects(phone('download',{i:0}),{status:403});
 assert.equal((await pc('download',{i:0})).data,data);
 const view={state:'payment',checkout:'https://rzp.io/r/fixture',deadline:now()+120000,suffix:'abcdef'};
 await pc('report',{view});assert.equal(frames.size,0);
 const v=await phone('status');assert.equal(v.sheets,2);assert.equal(v.checkout,view.checkout);
 tick(29000);assert.equal((await phone('status')).checkout,undefined);
 await pc('report',{view:{state:'cleared'}});
 assert.equal((await phone('claim')).state,'cleared');
 assert.equal((await pc('poll')).order,undefined);
 await assert.rejects(phone('submit',order),{status:409});
});
test('used or expired QR cannot be reused',async()=>{
 const f=fixture();await f.open();f.tick(300001);
 await assert.rejects(f.phone('claim'),{status:410});
 const g=fixture();await g.ready();await g.phone('leave');
 assert.equal((await g.pc('poll')).phase,'released');
 await assert.rejects(g.open(),{status:409});
 await assert.rejects(g.phone('submit',order),{status:409});
});
