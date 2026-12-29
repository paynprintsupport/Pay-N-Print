import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {admission,stationControl} from '../server/atm-control.mjs';
import {atmService} from '../server/atm-service.mjs';
import {shopService,ShopError} from '../server/shop-service.mjs';
const config={mode:'open',schedule:false,from:'08:00',to:'20:00',copies:3,sheets:6};
const code=randomBytes(32).toString('hex'),password=randomBytes(16).toString('hex');
const hash=s=>createHash('sha256').update(s).digest('hex');
const gate='d'.repeat(64),device='a'.repeat(64),client='b'.repeat(64);
const order={pages:1,copies:2,amount:400,wrapped:Buffer.alloc(256).toString('base64')};
function rig(){
 let time=Date.parse('2026-12-30T07:30:00+05:30');
 const clock=()=>time,records=new Map(),gates=new Map();
 const store={async read(id){return structuredClone(records.get(id))},
  async write(record,tag){
   if(records.get(record.id)?.tag!==tag)throw new ShopError('changed',409);
   records.set(record.id,{record:structuredClone(record),tag:(tag||0)+1});
  }};
 const control=stationControl(store);
 const shop=shopService(store,clock,hash(code));
 const atm=atmService({
  async read(id){return structuredClone(gates.get(id))},
  async write(id,data,etag){
   assert.equal(gates.get(id)?.etag||null,etag);
   gates.set(id,{data:structuredClone(data),etag:(etag||0)+1});
  },async purge(){}
 },hash(device),clock,control);
 const pc=(action,extra={})=>atm({action,gate,...extra},device);
 const phone=(action,extra={})=>atm({action,gate,client,...extra});
 const save=(changes,revision=0)=>control.edit({...config,revision,...changes},time,(name,n)=>{throw new ShopError(name,n)});
 const open=()=>pc('open',{publicKey:Buffer.alloc(294).toString('base64'),until:time+300000});
 return {shop,pc,phone,open,save,clock,control,tick:t=>time+=t};
}
test('IST daily and overnight windows include start, exclude end and respect manual holds',()=>{
 const at=t=>Date.parse('2026-12-30T'+t+':00+05:30');
 const day={...config,schedule:true};
 for(const [t,r] of [['07:59','hours'],['08:00','open'],['19:59','open'],['20:00','hours']])assert.equal(admission(day,at(t)),r);
 const night={...day,from:'22:30',to:'04:30'};
 for(const [t,r] of [['00:01','open'],['04:30','hours'],['22:29','hours'],['22:30','open']])assert.equal(admission(night,at(t)),r);
 assert.equal(admission({...night,mode:'paper'},at('23:59')),'paper');
});
test('station access is owner-only and concurrent edits cannot replace the latest settings',async()=>{
 const {shop}=rig();
 const owner=(await shop({action:'adminSetup',code,password})).session;
 const desk=(await shop({action:'register',name:'Local test',agree:true,password})).session;
 const edit={...config,action:'adminStationSave',revision:0,mode:'service'};
 for(const key of ['',desk]){
  await assert.rejects(shop({action:'adminStation'},key),/expired/);
  await assert.rejects(shop(edit,key),/expired/);
 }
 const saved=await shop(edit,owner);
 assert.equal(saved.data.changes[0].before.mode,'open');
 assert.equal(saved.data.state,'service');
 await assert.rejects(shop(edit,owner),/changed/);
 for(const bad of [{copies:4},{copies:3,sheets:1},{sheets:7},{from:'27:00'},{mode:'bogus'},{schedule:true,from:config.to}])
  await assert.rejects(shop({...edit,revision:1,...bad},owner),/details/);
 await shop({action:'adminLogout'},owner);
 await assert.rejects(shop({action:'adminStation'},owner),/expired/);
});
test('pausing after a QR appears stops new claims, resuming works on the same station',async()=>{
 const {open,save,pc,phone}=rig();
 await open();await pc('poll');await save({mode:'paper'});
 for(const fn of [()=>pc('poll'),()=>phone('claim')])await assert.rejects(fn(),{status:423});
 await save({mode:'open'},1);
 assert.equal((await phone('claim')).state,'waiting');
});
test('limits stay with each scan and an active order can settle during maintenance',async()=>{
 const {open,save,pc,phone,control,clock}=rig();
 await save({copies:2,sheets:2});
 await open();await phone('claim');await pc('ack');
 await save({mode:'service',copies:1,sheets:1},1);
 assert.deepEqual((await phone('status')).limits,{copies:2,sheets:2});
 await assert.rejects(phone('submit',{...order,pages:2,amount:800}),{status:400});
 await assert.rejects(phone('submit',{...order,copies:3,amount:600}),{status:400});
 await phone('submit',order);assert.equal((await pc('poll')).phase,'sent');
 await pc('report',{view:{state:'payment',checkout:'https://rzp.io/r/test',suffix:'abcdef',deadline:clock()+60000}});
 await pc('report',{view:{state:'cleared'}});await pc('report',{view:{state:'cleared'}});
 const staff=await control.snapshot(clock(),true);
 assert.deepEqual(staff.recent,[{at:clock(),stage:'cleared',sheets:2}]);
 assert.equal(staff.state,'service');
 assert.doesNotMatch(JSON.stringify(staff),/rzp.io|abcdef|wrapped|clientHash/);
 assert.deepEqual(await control.snapshot(clock()),{state:'service',copies:1,sheets:1});
});
test('connection requires a fresh authenticated poll and stale status is never ready',async()=>{
 const {open,pc,clock,tick,control}=rig();
 await open();assert.equal((await control.snapshot(clock())).state,'unknown');
 await pc('poll');assert.equal((await control.snapshot(clock())).state,'connected');
 tick(70001);assert.equal((await control.snapshot(clock())).state,'unknown');
});
test('portal settings stay scoped, rates do not change Q12 and /atm cannot become a shop',async()=>{
 const {shop}=rig();
 const owner=(await shop({action:'adminSetup',code,password})).session;
 const desk=await shop({action:'register',name:'Local test',agree:true,password});
 const id=desk.data.id;
 const publish={action:'publish',slug:'atm',id,rate:200,revision:1};
 await assert.rejects(shop(publish,desk.session),/details/);
 await shop({...publish,slug:'local-counter'},desk.session);
 const portal={channel:'stop',maxCopies:2,maxSides:7,colorRate:500,duplexRate:300,oddSingle:true};
 const edit={action:'adminUpdate',id,revision:2,plan:'Annual',paused:false,expiry:'',fee:0,rate:250,portal};
 await assert.rejects(shop({...edit,portal:{...portal,maxCopies:999}},owner),/details/);
 await assert.rejects(shop(edit,desk.session),/expired/);
 const {data}=await shop(edit,owner);
 assert.equal(data.history[0].after.accepting,false);
 assert.equal((await shop({action:'profile',slug:'local-counter'})).data.open,false);
 assert.equal((await shop({action:'adminStation'},owner)).data.config.mode,'open');
});
