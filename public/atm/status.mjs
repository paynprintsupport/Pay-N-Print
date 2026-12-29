const version=document.getElementById('version'), list=document.getElementById('env'), button=document.getElementById('checkBackend'), result=document.getElementById('backendResult');
try{
  const response=await fetch('/api/health',{cache:'no-store'});if(!response.ok)throw Error();
  const h=await response.json();version.textContent='Preview version '+h.version;button.disabled=!h.firebaseBackend;
  for(const [name,enabled] of [['Firebase web configuration',h.firebaseClient],['Limited Firebase backend',h.firebaseBackend],['Encrypted file relay',h.privateRelay],['Razorpay test settings',h.paymentTest]]){
    const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=name;dd.textContent=enabled?'Configured · verification pending':'Not configured';div.append(dt,dd);list.append(div);
  }
}catch{version.textContent='Preview configuration check unavailable.'}

button.onclick=async()=>{
  button.disabled=true;result.textContent='Checking Firebase…';
  try{
    // A reserved, non-customer ID. The exact application-level 404 is returned only after a successful Firestore read.
    const r=await fetch('/api/atm?op=public&id=paynprint_connection_probe',{cache:'no-store'});
    const d=await r.json();
    if(r.status===404&&d.error==='Kiosk unavailable.')result.textContent='Connection verified · Firestore read succeeded. Sign-in and shop creation still need testing.';
    else result.textContent='Connection not verified · check backend access and try again.';
  }catch{result.textContent='Connection test unavailable.';}
  finally{button.disabled=false;}
};
