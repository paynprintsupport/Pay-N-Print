export function createPortal(secret,telugu,selected,openPass){
  const $=id=>document.getElementById(id);
  const t=(en,te)=>telugu()?te:en;
  let data=null,version=0,timeout=0,timer=0,problem='',watch='',last=0;
  const key=()=>$('networkKey').value.trim();
  const request=(action,headers={},token=key())=>fetch('/device/'+action,{method:'POST',cache:'no-store',
    headers:{'X-PayNPrint-Key':secret,...headers},body:token,signal:AbortSignal.timeout(22000)});
  function stop(){
    if(watch)request('signal',{'X-PayNPrint-Printer':'stop'}).catch(()=>{});
    watch='';clearTimeout(timer);
  }
  function clear(){
    ++version;stop();data=null;problem='';clearTimeout(timeout);
    $('networkKey').value='';$('networkLoad').disabled=false;paint();
  }
  async function load(monitor){
    if(monitor&&!watch)return;
    const id=++version;
    clearTimeout(timer);
    $('networkLoad').disabled=$('agentStart').disabled=true;
    try{
      const res=monitor?await request('signal',{'X-PayNPrint-Printer':watch}):await request('network');
      const result=await res.json();
      if(id!==version)return;
      if(!res.ok)throw Error(result.error);
      data=result;last=Date.now();problem='';clearTimeout(timeout);
      timeout=setTimeout(clear,Math.min(900000,Math.max(0,result.until-last)));
    }catch(e){
      if(id!==version)return;
      problem=e.message;data=null;
      if(problem==='link'){watch='';$('networkKey').value='';}
    }finally{
      if(id===version){
        $('networkLoad').disabled=$('agentStart').disabled=false;
        if(watch)timer=setTimeout(()=>load(true),60000);
        paint();
      }
    }
  }
  async function open(j,button){
    const current=version;
    button.disabled=true;
    try{
      const res=await request('document',{'X-PayNPrint-Ref':j.ref});
      if(!res.ok)throw Error();
      const blob=await res.blob();
      const binding=res.headers.get('X-PayNPrint-Binding')||'';
      if(!!j.strict!==!!binding||(binding&&!/^[a-f0-9]{64}$/.test(binding)))throw Error();
      if(current===version)openPass(blob,{...j,binding});
    }catch{
      if(current===version)button.textContent=j.strict?t('Check payment key and receipt','చెల్లింపు కీ, రసీదు చూడండి'):t('Check key, file or active job','కీ, ఫైల్, ప్రస్తుత పని చూడండి');
    }finally{button.disabled=false;}
  }
  function paint(){
    const lang=telugu()?'te':'en';
    $('networkHeading').textContent=t('Online shop dashboard · Printer Agent','ఆన్‌లైన్ షాపు డ్యాష్‌బోర్డ్ · ప్రింటర్ ఏజెంట్');
    $('networkInfo').textContent=t('Paste a station key from your shop. Open a waiting file with the separate code, check the reference and confirm payment before printing. Payment-first orders sync after sheet and pickup checks. Check other orders in the shop dashboard.','మీ షాపు కీ ఇవ్వండి. విడిగా అందిన కోడ్‌తో ఫైల్ తెరవండి. నంబర్, చెల్లింపు సరిచూసి ప్రింట్ చేయండి. ముందుగా చెల్లించిన QR ఆర్డర్లలో షీట్లు, పికప్ తనిఖీ చేసినప్పుడు స్థితి మారుతుంది. ఇతర ఆర్డర్లు డ్యాష్‌బోర్డ్‌లో చూడండి.');
    $('shopPortal').href='https://www.paynprint.shop/shops?lang='+lang;
    $('shopPortal').textContent=t('Shop login ↗','షాపు లాగిన్ ↗');
    $('ownerPortal').href='https://www.paynprint.shop/admin?lang='+lang;
    $('ownerPortal').textContent=t('Super Admin ↗','సూపర్ అడ్మిన్ ↗');
    $('networkKey').placeholder=t('Private station key','స్టేషన్ కీ');
    $('networkKey').readOnly=!!watch;
    $('networkLoad').textContent=t('Load / Refresh','ఆర్డర్లు చూడండి');
    $('networkClear').textContent=t('Disconnect','డిస్‌కనెక్ట్');
    $('agentTitle').textContent=t('Printer availability','ప్రింటర్ అందుబాటు');
    $('agentHint').textContent=t('Select a printer on this PC. With an agent key, report readiness and duplex capability every minute while this tab is open. Stop and restart to change printers. Printing still requires approval.','PCలో ప్రింటర్ ఎంచుకోండి. ఈ ట్యాబ్ తెరిచి ఉన్నప్పుడు ఏజెంట్ కీతో ప్రతి నిమిషం ప్రింటర్ స్థితి, రెండు వైపుల సామర్థ్యం పంపవచ్చు. ప్రింటర్ మార్చాలంటే ఆపి మళ్లీ ప్రారంభించండి. ప్రింట్‌కు అనుమతి అవసరం.');
    $('agentStart').textContent=t('Start agent','ఏజెంట్ ప్రారంభించండి');
    $('agentStart').hidden=!!watch;
    $('agentStop').textContent=t('Stop agent','ఏజెంట్ ఆపండి');
    $('agentStop').hidden=!watch;
    const states={waiting:'వేచి ఉంది',printing:'ప్రింటింగ్',ready:'సిద్ధం',cash:'నగదు',unpaid:'చెల్లించలేదు',upi:'UPI',refunded:'రిఫండ్',attention:'పరిశీలించండి',busy:'బిజీ',offline:'ఆఫ్‌లైన్'};
    const label=k=>telugu()?states[k]||k:k;
    $('agentState').textContent=watch?watchName+' · '+(data?.state?label(data.state)+' · '+new Date(last).toLocaleTimeString():t('Connecting…','కనెక్ట్ అవుతోంది…')):'';
    const list=$('networkList');list.replaceChildren();
    if(!data){
      list.textContent=problem==='link'?t('Key invalid or expired. Use an agent key for monitoring.','కీ సరిగా లేదు లేదా గడువు ముగిసింది. పర్యవేక్షణకు ఏజెంట్ కీ వాడండి.'):
        problem==='printer'?t('Select a printer and enter an agent key.','ప్రింటర్ ఎంచుకుని ఏజెంట్ కీ ఇవ్వండి.'):problem?t('Check the connection and retry.','ఇంటర్నెట్ కనెక్షన్ సరిచూడండి.'):'';
      return;
    }
    const heading=document.createElement('b');
    heading.textContent=data.name+' · '+data.jobs.length+t(' open orders',' పెండింగ్ ఆర్డర్లు');list.append(heading);
    for(const j of data.jobs){
      const order=document.createElement('p');
      order.textContent=[j.ref,j.color?t('Colour','కలర్'):t('B&W','నలుపు తెలుపు'),j.pages+' × '+j.copies,j.sides==='double'?t('Duplex','రెండు వైపులు'):t('Single','ఒక వైపు'),'₹'+j.amount/100,label(j.receipt),label(j.status)].join(' · ');
      const held=j.strict&&!['cash','upi'].includes(j.receipt);
      if(j.strict&&j.status==='waiting')order.textContent+=held?t(' · Payment on hold',' · చెల్లింపు నిలిపివేశారు'):t(' · Receipt recorded',' · రసీదు నమోదైంది');
      if(!held&&watch&&j.status==='waiting'&&j.fileUntil>Date.now()){
        const b=document.createElement('button');
        b.textContent=t('Open encrypted file','ఫైల్ తెరవండి');b.onclick=()=>open(j,b);order.append(b);
      }
      list.append(order);
    }
  }
  let watchName='';
  $('agentStart').onclick=()=>{
    const printer=selected();
    if(!printer||!key()){data=null;problem='printer';paint();return;}
    watch=printer.id;watchName=printer.name;data=null;problem='';paint();load(true);
  };
  $('agentStop').onclick=clear;
  $('networkLoad').onclick=()=>load(!!watch);
  $('networkClear').onclick=clear;
  $('networkKey').oninput=()=>{++version;data=null;problem='';$('networkLoad').disabled=$('agentStart').disabled=false;paint();};
  window.addEventListener('pagehide',clear);
  // Refresh the open-orders list immediately after an online transition.
  paint.refreshOrders=()=>{
    if(watch)load(true);
  };
  paint.releaseKey=printer=>watch&&watch===printer?key():'';
  return paint;
}
