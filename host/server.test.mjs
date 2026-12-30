import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {once} from 'node:events';import {createHost} from './server.mjs';
import {paymentMode,paymentConfigured} from '../only-atm/payment-mode.mjs';import {razorpay} from '../only-atm/gateway.mjs';
test('local routes, raw signature bytes, unsafe host and static privacy',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'pnp-host-')),pub=join(dir,'public'),corp=join(dir,'corporate');mkdirSync(pub);mkdirSync(corp);mkdirSync(join(pub,'atm'));writeFileSync(join(corp,'index.html'),'corporate');writeFileSync(join(pub,'atm','print.html'),'customer');writeFileSync(join(dir,'.env'),'private-secret');let raw;
 const server=createHost({publicDir:pub,corporateDir:corp,api:{'/api/jobs':(req,res)=>res.end(req.body),'/api/payment-webhook':async req=>{raw=Buffer.from(await req.arrayBuffer());return new Response('ok')}}});
 server.listen(0,'127.0.0.1');await once(server,'listening');const base='http://127.0.0.1:'+server.address().port;
 try{
 assert.equal(await(await fetch(base+'/')).text(),'corporate');
 assert.equal(await(await fetch(base+'/print/kiosk1')).text(),'customer');
 assert.equal((await fetch(base+'/../.env')).status,404);
 assert.equal((await fetch(base+'/api/unknown')).status,404);
 assert.equal((await fetch(base+'/api/jobs',{method:'POST',headers:{Origin:'https://evil.example'},body:'{}'})).status,403);
 const input=' { "a": 1 } ';await fetch(base+'/api/payment-webhook',{method:'POST',body:input});assert.equal(raw.toString(),input);
 assert.equal((await fetch(base+'/api/jobs',{method:'POST',body:'x'.repeat(1_000_001)})).status,413);
 }finally{server.close();await once(server,'close');rmSync(dir,{recursive:true,force:true})}
});
test('live payment requires local host, explicit approval, correct key and webhook; preview rejects it',async()=>{
 const e={PNP_SELFHOST:'1',PNP_PAYMENT_MODE:'live',ATM_PUBLIC_ORIGIN:'https://paynprint.shop',ATM_RAZORPAY_KEY_ID:'rzp_live_example',ATM_RAZORPAY_KEY_SECRET:'placeholder',ATM_RAZORPAY_WEBHOOK_SECRET:'placeholder'};
 assert.equal(paymentMode(e),'test');assert.equal(paymentConfigured(e),false);
 e.PNP_LIVE_APPROVED='PHYSICAL_TEST_AND_WEBHOOK_VERIFIED';assert.equal(paymentMode(e),'live');assert.equal(paymentConfigured(e),true);
 assert.equal(paymentConfigured({...e,VERCEL_ENV:'preview'}),false);assert.equal(paymentConfigured({...e,ATM_RAZORPAY_WEBHOOK_SECRET:''}),false);
 let calls=0;const gateway=razorpay({keyId:e.ATM_RAZORPAY_KEY_ID,keySecret:e.ATM_RAZORPAY_KEY_SECRET,mode:paymentMode(e),fetchImpl:async()=>{calls++;return {ok:true,json:async()=>({items:[]})}}});
 assert.deepEqual(await gateway.checkTestConnection(),{verified:true});assert.equal(calls,1);
});
