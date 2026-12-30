const el=document.getElementById('version'),list=document.getElementById('env');
try{
 const r=await fetch('/api/health',{cache:'no-store'});if(!r.ok)throw Error();const h=await r.json();
 el.textContent=h.version+' · '+h.paymentMode.toUpperCase()+' PAYMENT MODE';
 for(const [name,ok] of [['Local SQLite database',h.storage],['Firebase Google login settings',h.firebaseClient],['Super Admin allowlist',h.superAdminConfigured],['Private encrypted file relay',h.privateRelay],['Razorpay credentials configured',h.paymentConfigured]]){
  const block=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=name;dd.textContent=ok?'Configured':'Pending';block.append(dt,dd);list.append(block);
 }
}catch{el.textContent='Server status unavailable.'}
