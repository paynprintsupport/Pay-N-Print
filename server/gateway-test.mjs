import {randomBytes} from 'node:crypto';

// Shop-scoped Razorpay TEST diagnostics. No reference to the customer queue or real receipts.
const price=1000;
const visible=r=>({configured:true,state:r.state,amount:price,expires:r.expires,url:r.state==='pending'?r.url:undefined});
function safeURL(raw){
  const u=new URL(raw);
  if(u.protocol!=='https:'||!['rzp.io','razorpay.com'].includes(u.hostname)||u.port||u.username||u.password)throw Error();
  return u.href;
}
function validLink(x,reference){
  return x&&/^plink_[A-Za-z0-9]+$/.test(x.id)&&x.reference_id===reference&&x.currency==='INR'&&
    x.amount===price&&x.accept_partial===false;
}
export function testGateway(id,env=process.env,fetcher=fetch){
  if(!/^[A-F0-9]{12}$/.test(id))return null;
  const key=env['PNP_TEST_ID_'+id],secret=env['PNP_TEST_SECRET_'+id];
  if(typeof key!=='string'||!/^rzp_test_[a-zA-Z0-9]+$/.test(key)||typeof secret!=='string'||secret.trim().length<12)return null;
  return async (path,body)=>{
    const response=await fetcher('https://api.razorpay.com/v1/'+path,{
      method:body?'POST':'GET',headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(9000)
    });
    if(!response.ok)throw Error();
    return response.json();
  };
}
export async function sandbox(store,shopId,action,now,provider=testGateway(shopId)){
  if(!provider)return {configured:false,state:'disabled'};
  const id='_testpay_'+shopId;
  const item=await store.read(id);
  const row=item?.record;
  const current=row&&row.expires>now;
  if(action==='testState')return current?visible(row):{configured:true,state:'idle'};
  if(action==='testStart'){
    if(current)return visible(row);
    const reference='PNPT'+randomBytes(12).toString('hex');
    const expires=now+30*60000;
    // Reserve the attempt before contacting the provider. A timeout never sends a second creation.
    const next={id,reference,expires,state:'starting'};
    await store.write(next,item?.tag);
    const reserved=await store.read(id);
    if(reserved?.record.reference!==reference)throw Error();
    try{
      const link=await provider('payment_links/',{reference_id:reference,amount:price,currency:'INR',accept_partial:false,
        description:'PayNPrint test only',expire_by:Math.floor(expires/1000),notify:{sms:false,email:false},reminder_enable:false});
      if(!validLink(link,reference)||link.status!=='created'||link.amount_paid!==0)throw Error();
      next.url=safeURL(link.short_url);next.link=link.id;next.state='pending';
    }catch{next.state='review';}
    await store.write(next,reserved.tag);
    return visible(next);
  }
  if(!current)return {configured:true,state:'idle'};
  if(!row.link||!/^plink_[A-Za-z0-9]+$/.test(row.link))return visible(row);
  const link=await provider('payment_links/'+row.link);
  let state='review';
  if(validLink(link,row.reference)&&link.id===row.link){
    if(link.status==='created'&&link.amount_paid===0&&!row.payment)state='pending';
    if(link.status==='paid'&&link.amount_paid===price&&Array.isArray(link.payments)&&link.payments.length===1){
      const p=link.payments[0];
      if(p.status==='captured'&&/^pay_[A-Za-z0-9]+$/.test(p.payment_id)&&(!row.payment||row.payment===p.payment_id)){
        const verified=await provider('payments/'+p.payment_id);
        if(verified.id===p.payment_id&&verified.entity==='payment'&&verified.status==='captured'&&verified.captured===true&&
           verified.amount===price&&verified.currency==='INR'&&verified.amount_refunded===0&&!verified.refund_status){
          state='verified';row.payment=p.payment_id;
        }
      }
    }
  }
  row.state=state;
  await store.write(row,item.tag);
  return visible(row);
}
