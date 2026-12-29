import { api, byId, node, status, t, translate, jobsApi } from './common.mjs';
const kioskId=location.pathname.split('/').filter(Boolean).at(-1);
const key='atm-customer-'+kioskId;
let record, failed, selected=[], converted=[], session, order, busy=false, uploading=false, pollTimer, uploadText='', refreshing=false;
const fmt=value=>value==null?t('noColour'):new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value/100);
const stages=['stageScan','stageUpload','stagePay','stagePrint','stageDone'];
function stage(){
  if(order?.status==='completed')return 4;
  if(['queued','printing','print_review'].includes(order?.status))return 3;
  if(order?.amountPaise||['payment_creating','awaiting_payment','payment_review','quoted'].includes(order?.status))return 2;
  return record?1:0;
}
function step(){
  const items=byId('steps');items.replaceChildren();
  stages.forEach((s,i)=>{const li=node('li',t(s));li.className=i<stage()?'done':i===stage()?'current':'';if(i===stage())li.setAttribute('aria-current','step');items.append(li)});
}
function renderTracking(){
  if(!order)return;
  const current=order.status;
  const labels={uploading:'stageUpload',quoted:'readyPayment',payment_creating:'waitingPayment',awaiting_payment:'waitingPayment',queued:'paidQueued',printing:'printing',completed:'complete',print_review:'reviewRequired',payment_review:'paymentProblem',payment_expired:'paymentExpired'};
  byId('trackingPanel').hidden=!['awaiting_payment','queued','printing','completed','print_review','payment_review','payment_expired','payment_creating'].includes(current);
  byId('stateText').textContent=t(labels[current]||'loading');
  byId('printProgress').value=current==='completed'?100:order.totalSheets?100*order.printedSheets/order.totalSheets:0;
  byId('sheets').textContent=order.totalSheets?t('sheets')+' '+(order.printedSheets||0)+' / '+order.totalSheets:'';
  byId('orderRef').textContent='Order '+order.id;
  byId('nextCustomer').hidden=!['completed','print_review','payment_review','payment_expired'].includes(current);
  byId('refresh').hidden=['completed','print_review','payment_review'].includes(current);
  byId('paymentPanel').hidden=!['quoted','awaiting_payment'].includes(current);
  if(order.amountPaise){byId('amount').textContent=fmt(order.amountPaise);byId('orderSummary').textContent=order.totalSheets+' '+t('sheetCount')+' · A4';}
  step();
}
function renderOptions(){
  if(!converted.length)return;
  const list=byId('optionsList');list.replaceChildren();
  converted.forEach((file,i)=>{
    const f=node('article');f.className='fileCard';
    const name=node('strong',file.name);const desc=node('p',file.pages+' '+t('pages')+' · A4');
    const row=node('div');row.className='fileControls';
    const copies=node('label',t('copies'));const input=node('input');input.type='number';input.min=1;input.max=20;input.value=file.copies;input.onchange=()=>file.copies=Number(input.value);copies.append(input);
    const mode=node('label',t('mode'));const select=node('select');
    for(const m of ['bw','colour']){const option=node('option',t(m)+(record.ratesPaise[m]===null?' ('+t('noColour')+')':' · '+fmt(record.ratesPaise[m])));option.value=m;option.disabled=record.ratesPaise[m]===null;select.append(option);}
    select.value=file.mode;select.onchange=()=>file.mode=select.value;mode.append(select);
    row.append(copies,mode);f.append(name,desc,row);list.append(f);
  });
}
function render(){
  if(failed){status(failed===404?t('unavailable'):failed,true);return;}
  if(!record)return;
  byId('shopTitle').textContent=record.shopName;
  const d=byId('details');d.replaceChildren();
  for(const [label,value] of [['paper','A4'],['limit',50],['bw',fmt(record.ratesPaise.bw)],['colour',fmt(record.ratesPaise.colour)]]){const block=node('div');block.append(node('dt',t(label)),node('dd',String(value)));d.append(block);}
  d.hidden=false;byId('steps').hidden=false;
  byId('uploadPanel').hidden=!!order||!!converted.length;
  byId('optionsPanel').hidden=!converted.length||!!order;
  byId('upload').disabled=busy||!selected.length;
  byId('pay').disabled=busy;byId('cancelQuote').hidden=order?.status!=='quoted';byId('quote').disabled=busy;byId('replaceFiles').disabled=busy;byId('files').disabled=busy;
  if(!order){byId('trackingPanel').hidden=true;byId('paymentPanel').hidden=true;}
  renderOptions();renderTracking();step();
  if(uploading)status(uploadText);
}
const auth=()=>({kioskId,jobId:session.id,accessToken:session.accessToken});
async function refresh(){
  if(!session||!order||refreshing)return;
  refreshing=true;
  try {
    const next=await jobsApi('state',auth());
    if(!session||session.id!==next.id)return;
    const rank={quoted:1,payment_creating:2,awaiting_payment:3,payment_expired:4,queued:5,printing:6,completed:7,print_review:7,payment_review:7};
    if((rank[next.status]??0)<(rank[order.status]??0))return;
    order=next;render();
    if(['completed','print_review','payment_review','payment_expired'].includes(order.status))clearInterval(pollTimer);
  }catch(e){status(e.message,true);}finally{refreshing=false;}
}
function poll(){clearInterval(pollTimer);pollTimer=setInterval(refresh,3000);}
function startNew(){
  clearInterval(pollTimer);sessionStorage.removeItem(key);session=null;order=null;converted=[];selected=[];byId('files').value='';byId('uploadList').replaceChildren();status('');render();
}
function uploadFile(file,info,url,index){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();xhr.open('POST',url);
    xhr.setRequestHeader('Authorization','Bearer '+info.ticket);xhr.setRequestHeader('Content-Type','application/octet-stream');xhr.setRequestHeader('X-Filename',encodeURIComponent(file.name));
    xhr.upload.onprogress=e=>{if(e.lengthComputable){uploadText=t('uploading')+' '+(index+1)+'/'+selected.length+' · '+Math.round(e.loaded/e.total*100)+'%';status(uploadText);}};
    xhr.upload.onload=()=>{uploadText=t('converting')+' '+(index+1)+'/'+selected.length;status(uploadText);};
    xhr.onload=()=>{let data;try{data=JSON.parse(xhr.responseText);}catch{reject(Error(t('uploadError')));return;}if(xhr.status>=200&&xhr.status<300)resolve(data);else reject(Error(data.detail||t('uploadError')));};
    xhr.onerror=()=>reject(Error(t('uploadError')));xhr.timeout=180000;xhr.ontimeout=xhr.onerror;xhr.send(file);
  });
}
async function run(action){if(busy)return;busy=true;render();try{await action();}catch(e){status(e.message,true);}finally{busy=false;render();}}
byId('files').onchange=()=>{
  selected=[...byId('files').files];const list=byId('uploadList');list.replaceChildren();
  if(selected.length>10||selected.some(f=>!f.size||f.size>50*1024*1024)){selected=[];byId('files').value='';status(t('fileLimit'),true);}
  else {for(const f of selected)list.append(node('p',f.name));status('');}render();
};
byId('upload').onclick=()=>run(async()=>{
  if(!selected.length)return;
  uploading=true;converted=[];
  try{
    session=await jobsApi('create',{kioskId,count:selected.length});
    for(let i=0;i<selected.length;i++){const data=await uploadFile(selected[i],session.uploads[i],session.uploadUrl,i);converted.push({...data,copies:1,mode:'bw'});}
    status(t('converted'));
  }catch(e){converted=[];session=null;throw e;}finally{uploading=false;}
});
byId('quote').onclick=()=>run(async()=>{
  order=await jobsApi('quote',{...auth(),files:converted.map(({proof,copies,mode})=>({proof,copies,mode}))});
  sessionStorage.setItem(key,JSON.stringify({id:session.id,accessToken:session.accessToken}));status('');
});
byId('pay').onclick=()=>run(async()=>{
  if(!window.Razorpay)throw Error(t('checkoutUnavailable'));
  const result=await jobsApi('checkout',auth());order=result;render();poll();
  const checkout=new window.Razorpay({key:result.keyId,amount:result.amountPaise,currency:'INR',order_id:result.gatewayId,name:'PayNPrint · '+record.shopName,
    config:{display:{blocks:{upi:{name:'UPI',instruments:[{method:'upi'}]}},sequence:['block.upi'],preferences:{show_default_blocks:false}}},
    handler:async response=>{try{order=await jobsApi('state',{...auth(),callback:response});render();}catch(e){status(e.message,true);}refresh();},
    modal:{ondismiss:()=>refresh()}});
  checkout.open();
});
byId('cancelQuote').onclick=startNew;byId('replaceFiles').onclick=startNew;byId('nextCustomer').onclick=startNew;byId('refresh').onclick=refresh;
translate(render);
try{
  record=await api('public',{params:{id:kioskId}});
  try{session=JSON.parse(sessionStorage.getItem(key)||'null');if(session){order=await jobsApi('state',auth());poll();}}catch{sessionStorage.removeItem(key);session=null;order=null;}
  status('');
}catch(e){failed=e.status===404?404:e.message;}
render();
