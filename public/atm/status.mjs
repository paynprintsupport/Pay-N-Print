const version=document.getElementById('version'), list=document.getElementById('env'), button=document.getElementById('checkBackend'), result=document.getElementById('backendResult');
try{
  const response=await fetch('/api/health',{cache:'no-store'});if(!response.ok)throw Error();
  const h=await response.json();version.textContent='Preview version '+h.version;button.disabled=!h.firebaseBackend;
  const reasons={missing_backend_login:'Restricted backend login is not configured.',backend_account_pending:'Backend account creation and permission verification in progress.',missing:'Service Account secret is missing.',invalid_json:'Invalid JSON; paste the complete downloaded Service Account JSON.',not_object:'Service Account must be a JSON object.',missing_project_id:'JSON is missing project_id.',wrong_project:'JSON project_id differs from this Firebase project.',incomplete_service_account:'JSON is not a complete service account credential.',unexpected_account:'JSON belongs to a different service account.'};
  if(!h.firebaseBackend)result.textContent=reasons[h.firebaseBackendState]||'Backend configuration needs attention.';
  for(const [name,enabled] of [['Firebase web configuration',h.firebaseClient],['Restricted Firebase backend login',h.firebaseBackend],['Super Admin allowlist',h.superAdminConfigured],['Encrypted file relay',h.privateRelay],['Razorpay test settings',h.paymentTest]]){
    const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=name;dd.textContent=enabled?'Configured · verification pending':name==='Restricted Firebase backend login'?'Needs configuration review':'Not configured';div.append(dt,dd);list.append(div);
  }
}catch{version.textContent='Preview configuration check unavailable.'}

button.onclick=async()=>{
  button.disabled=true;result.textContent='Checking Firebase…';
  try{
    // A reserved, non-customer ID. The exact application-level 404 is returned only after a successful Firestore read.
    const r=await fetch('/api/atm?op=public&id=paynprint_connection_probe',{cache:'no-store'});
    const d=await r.json();
    if(r.status===404&&d.error==='Kiosk unavailable.')result.textContent='Connection verified · Firestore read succeeded. Google sign-in previously verified.';
    else result.textContent='Connection not verified · check backend access and try again.';
  }catch{result.textContent='Connection test unavailable.';}
  finally{button.disabled=false;}
};
