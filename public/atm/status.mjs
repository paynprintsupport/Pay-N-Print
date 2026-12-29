const version=document.getElementById('version'), list=document.getElementById('env');
try{
  const response=await fetch('/api/health',{cache:'no-store'});if(!response.ok)throw Error();
  const h=await response.json();version.textContent='Preview version '+h.version;
  for(const [name,enabled] of [['Firebase web configuration',h.firebaseClient],['Limited Firebase backend',h.firebaseBackend],['Encrypted file relay',h.privateRelay],['Razorpay test settings',h.paymentTest]]){
    const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=name;dd.textContent=enabled?'Configured · verification pending':'Not configured';div.append(dt,dd);list.append(div);
  }
}catch{version.textContent='Preview configuration check unavailable.'}
