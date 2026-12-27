import {sandbox,testGateway} from '../server/gateway-test.mjs';
import {randomBytes} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';

const id='A1234567890B';
test('no live or cross-shop keys and only server-to-server test calls',async()=>{
  const key='PNP_TEST_ID_'+id,secret='PNP_TEST_SECRET_'+id;
  const env={[key]:'rzp_live_example',[secret]:randomBytes(20).toString('hex')};
  assert.equal(testGateway(id,env),null);
  assert.equal(testGateway(id,{}),null);
  assert.deepEqual(await sandbox({},id,'testStart',1,null),{configured:false,state:'disabled'});
  env[key]='rzp_test_example';
  assert.equal(testGateway('A1234567890A',env),null);
  const mock=testGateway(id,env,async(url,options)=>{
    assert.equal(url,'https://api.razorpay.com/v1/payment_links/');
    assert.equal(options.redirect,'error');assert.equal(options.method,'POST');
    assert.match(options.headers.Authorization,/^Basic /);
    return Response.json({ok:true});
  });
  assert.equal((await mock('payment_links/',{})).ok,true);
});
function fixture(){
  let box,starts=0;
  const store={
    read:async name=>{assert.equal(name,'_testpay_'+id);return structuredClone(box);},
    write:async(record,tag)=>{assert.equal(record.id,'_testpay_'+id);assert.equal(box?.tag,tag);box={record:structuredClone(record),tag:(tag||0)+1};}
  };
  const link={id:'plink_Example1',amount:1000,currency:'INR',status:'created',amount_paid:0,accept_partial:false,short_url:'https://rzp.io/i/example'};
  const payment={entity:'payment',id:'pay_Example1',status:'captured',amount_refunded:0,captured:true,currency:'INR',amount:1000};
  const api=async(path,body)=>{
    if(body){
      starts++;assert.equal(path,'payment_links/');assert.equal(body.amount,1000);assert.ok(!body.customer);
      link.reference_id=body.reference_id;
      return link;
    }
    if(path==='payment_links/plink_Example1')return link;
    assert.equal(path,'payments/pay_Example1');return payment;
  };
  return {link,payment,starts:()=>starts,run:(action,time=1,provider=api)=>sandbox(store,id,'test'+action,time,provider)};
}
test('test link isolated from sales, verified with both provider responses',async()=>{
  const {run,starts,link,payment}=fixture();
  assert.equal((await run('State')).state,'idle');
  assert.equal((await run('Start')).state,'pending');
  await run('Start');assert.equal(starts(),1);
  assert.equal((await run('Check')).state,'pending');
  Object.assign(link,{status:'paid',amount_paid:1000,payments:[{payment_id:payment.id,status:'captured'}]});
  assert.equal((await run('Check')).state,'verified');
  assert.equal((await run('State')).url,undefined);
  for(const [obj,k,v] of [[link,'currency','USD'],[link,'amount_paid',999],[link,'reference_id','other'],[link,'payments',[]],
    [payment,'captured',false],[payment,'amount',900],[payment,'amount_refunded',1],[payment,'refund_status','partial']]){
    const original=obj[k];obj[k]=v;
    assert.equal((await run('Check')).state,'review');obj[k]=original;
  }
  assert.equal((await run('Check',1800002)).state,'idle');
});
test('malformed URL and lost creation response fail closed without automatic retry',async()=>{
  const f=fixture();f.link.short_url='https://rzp.io.example.org/x';
  assert.equal((await f.run('Start')).state,'review');
  const g=fixture();
  assert.equal((await g.run('Start',1,async()=>{throw Error();})).state,'review');
  assert.equal((await g.run('Start')).state,'review');assert.equal(g.starts(),0);
});
