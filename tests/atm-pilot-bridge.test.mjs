import test from 'node:test';import assert from 'node:assert/strict';import {agentBridge,webhookBridge} from '../server/atm-pilot-bridge.mjs';
const origin='https://www.paynprint.shop',id='cc25cc53-d89d-4c4c-8946-b66496254036',machineSecret='x'.repeat(43),cred={kioskId:id,machineSecret};
const opts=fetchImpl=>({environment:'production',getToken:async()=> 'fake-oidc-test-only',fetchImpl});
const agent=(op,b,extra={})=>new Request(origin+'/api/atm-pilot-agent?op='+op,{method:'POST',headers:{'content-type':'application/json',...extra},body:JSON.stringify(b)});
const hook=(body,sig)=>new Request(origin+'/api/atm-pilot-webhook',{method:'POST',headers:{'content-type':'application/json','x-razorpay-signature':sig},body});
test('machine proxy accepts only fixed machine operations with validated credential shape',async()=>{
 let calls=0;const o=opts(async()=>{calls++;return Response.json({paired:true});});
 for(const op of ['pair','checkout','release','state','paymentStatus','https://evil.example'])assert.equal((await agentBridge(agent(op,cred),o)).status,404);
 assert.equal((await agentBridge(agent('probe',{...cred,machineSecret:'bad'}),o)).status,400);
 assert.equal((await agentBridge(agent('poll',{...cred,ready:true,colour:false,relayReady:true,viewer:{admin:true}}),o)).status,400);
 assert.equal((await agentBridge(agent('probe',cred,{origin:'https://another.example'}),o)).status,403);
 assert.equal((await agentBridge(agent('probe',cred),{...o,environment:'preview'})).status,503);assert.equal(calls,0);
});
test('machine probe forwards only to fixed preview and does not expose OIDC token',async()=>{
 const r=await agentBridge(agent('probe',cred),opts(async(url,opt)=>{
  assert.equal(url,'https://pay-n-print-git-only-atm-v2-pay-n-print.vercel.app/api/jobs?op=probe');
  assert.equal(opt.redirect,'error');assert.equal(opt.headers['x-vercel-trusted-oidc-idp-token'],'fake-oidc-test-only');assert.deepEqual(JSON.parse(opt.body),cred);
  return Response.json({paired:true,pilot:true});
 }));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{paired:true,pilot:true});
});
test('invalid paired machine and protected HTML fail closed',async()=>{
 const auth=await agentBridge(agent('poll',{...cred,ready:true,colour:false,relayReady:true}),opts(async()=>Response.json({error:'Printer is not paired.'},{status:401})));
 assert.equal(auth.status,401);
 const html=await agentBridge(agent('probe',cred),opts(async()=>new Response('<html>login</html>',{status:401,headers:{'content-type':'text/html'}})));
 assert.equal(html.status,503);
});
test('webhook forwards exact signed bytes and fixed destination, not caller URL or secrets',async()=>{
 const raw=' { "event":"order.paid", "payload":{"order":{"entity":{"id":"order_example","receipt":"'+id+'"}}}}\n';
 const r=await webhookBridge(hook(raw,'a'.repeat(64)),opts(async(url,opt)=>{
  assert.equal(url,'https://pay-n-print-git-only-atm-v2-pay-n-print.vercel.app/api/payment-webhook');
  assert.equal(opt.headers['x-razorpay-signature'],'a'.repeat(64));assert.equal(new TextDecoder().decode(opt.body),raw);return Response.json({accepted:true});
 }));assert.equal(r.status,200);assert.deepEqual(await r.json(),{received:true,accepted:true});
});
test('unsigned or unrelated webhook never reaches Preview',async()=>{
 let calls=0;const o=opts(async()=>{calls++;return Response.json({accepted:true})});
 assert.equal((await webhookBridge(hook('{}','bad'),o)).status,401);
 assert.equal((await webhookBridge(hook(JSON.stringify({event:'payment.failed'}),'a'.repeat(64)),o)).status,400);assert.equal(calls,0);
});
test('read-only connectivity check does not expose token or create a payment or shop',async()=>{
 const calls=[];
 const r=await agentBridge(new Request(origin+'/api/atm-pilot-agent?check=1&provider_check=1'),opts(async(url,opt)=>{
  calls.push(url);if(url.endsWith('op=probe')){const p=JSON.parse(opt.body);assert.equal(p.kioskId,'00000000-0000-0000-0000-000000000000');return Response.json({error:'Printer is not paired.'},{status:401});}
  assert.equal(opt.headers['x-razorpay-signature'],'0'.repeat(64));return Response.json({error:'Webhook not configured.'},{status:503});
 }));
 assert.deepEqual(await r.json(),{pilot:true,agentReachable:true,webhook:'configuration_pending',agentStatus:'connected',webhookStatus:'connected'});assert.equal(calls.length,2);
});

