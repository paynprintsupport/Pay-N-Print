export function createPortal(secret,telugu) {
  const $=id=>document.getElementById(id);
  const t=(en,te)=>telugu()?te:en;
  let data,version=0,timeout=0,problem='';
  function clear(){
    ++version;data=null;problem='';clearTimeout(timeout);
    $('networkKey').value='';$('networkLoad').disabled=false;paint();
  }
  function paint(){
    const lang=telugu()?'te':'en';
    $('networkHeading').textContent=t('Online shop dashboard','ఆన్‌లైన్ షాపు డ్యాష్‌బోర్డ్');
    $('networkInfo').textContent=t('Open your shop dashboard and create a Windows Station key. Paste it below to view open orders. Match the reference on the .pnp pass before printing. Update order status in the shop dashboard.','షాపు డ్యాష్‌బోర్డ్‌లో Windows స్టేషన్ కీ తయారు చేసి ఇక్కడ ఇవ్వండి. ప్రింట్‌కు ముందు .pnp నంబర్ సరిపోల్చండి. ఆర్డర్ స్థితిని షాపు డ్యాష్‌బోర్డ్‌లో మార్చండి.');
    $('shopPortal').href='https://www.paynprint.shop/shops?lang='+lang;
    $('shopPortal').textContent=t('Shop login ↗','షాపు లాగిన్ ↗');
    $('ownerPortal').href='https://www.paynprint.shop/admin?lang='+lang;
    $('ownerPortal').textContent=t('Super Admin ↗','సూపర్ అడ్మిన్ ↗');
    $('networkKey').placeholder=t('Private station key','స్టేషన్ కీ');
    $('networkLoad').textContent=t('Load / Refresh','ఆర్డర్లు చూడండి');
    $('networkClear').textContent=t('Disconnect','డిస్‌కనెక్ట్');
    const list=$('networkList');list.replaceChildren();
    if(!data){
      list.textContent=problem==='link'?t('Key invalid or expired.','కీ సరిగా లేదు లేదా గడువు ముగిసింది.'):problem?t('Check the connection and retry.','ఇంటర్నెట్ కనెక్షన్ సరిచూడండి.'):'';
      return;
    }
    const heading=document.createElement('b');
    heading.textContent=data.name+' · '+data.jobs.length+t(' open orders',' పెండింగ్ ఆర్డర్లు');list.append(heading);
    const states={waiting:'వేచి ఉంది',printing:'ప్రింటింగ్',ready:'సిద్ధం',cash:'నగదు',unpaid:'చెల్లించలేదు',upi:'UPI',refunded:'రిఫండ్'};
    const label=k=>telugu()?states[k]||k:k;
    for(const j of data.jobs){
      const order=document.createElement('p');
      order.textContent=[j.ref,j.pages+' × '+j.copies,j.sides==='double'?t('Duplex','రెండు వైపులు'):t('Single','ఒక వైపు'),'₹'+j.amount/100,label(j.receipt),label(j.status)].join(' · ');
      list.append(order);
    }
  }
  $('networkLoad').onclick=async()=>{
    const id=++version;
    $('networkLoad').disabled=true;
    try{
      const res=await fetch('/device/network',{method:'POST',cache:'no-store',headers:{'X-PayNPrint-Key':secret},body:$('networkKey').value.trim()});
      const result=await res.json();
      if(id!==version)return;
      if(!res.ok)throw Error(result.error);
      data=result;problem='';clearTimeout(timeout);
      timeout=setTimeout(clear,Math.min(900000,Math.max(0,result.until-Date.now())));
    }catch(e){if(id===version){problem=e.message;data=null;}}
    finally{if(id===version){$('networkLoad').disabled=false;paint();}}
  };
  $('networkClear').onclick=clear;
  $('networkKey').oninput=()=>{++version;data=null;problem='';$('networkLoad').disabled=false;paint();};
  window.addEventListener('pagehide',clear);
  return paint;
}
