import {report} from '/shops/report.js';

export function stationPage(data,{view,t,stamp,el,btn,select,table,summary,run,call,dashboard,notice}){
 const c=data.config;
 const modes=[
  ['open',t('Accept scans','స్కాన్లను అనుమతించు')],['paper',t('Pause · refill paper','పాజ్ · పేపర్ వేయాలి')],
  ['break',t('Pause · break','పాజ్ · విరామం')],['service',t('Pause · maintenance','పాజ్ · మరమ్మతు')]];
 const words={
  connected:t('QR connection active','QR కనెక్షన్ ఉంది'),
  waiting:t('Waiting for next QR','తదుపరి QR కోసం వేచి ఉంది'),
  busy:t('Order in progress','ఆర్డర్ నడుస్తోంది'),
  hours:t('Outside hours','పని వేళలు ముగిశాయి'),
  unknown:t('No recent signal','తాజా సిగ్నల్ లేదు'),
  cleared:t('Queue cleared','క్యూ ఖాళీ అయింది'),
  unpaid:t('Unpaid','చెల్లింపు కాలేదు'),
  review:t('Check at the PC','PCలో తనిఖీ చేయండి'),
  ...Object.fromEntries(modes)
 };
 const phases={open:t('QR offered','QR అందుబాటులో ఉంది'),linked:t('Phone connected','ఫోన్ కనెక్ట్ అయింది'),file:t('File selection','ఫైల్ ఎంపిక'),sent:t('File transfer','ఫైల్ బదిలీ'),creating:t('Preparing payment','చెల్లింపుకు సిద్ధమవుతోంది'),payment:t('UPI verification','UPI తనిఖీ'),progress:t('Printing','ప్రింటింగ్'),submitted:t('Sent to queue','క్యూకి పంపారు'),hold:t('New scans paused','స్కాన్లు పాజ్ చేశారు'),closed:t('Session ended','సెషన్ ముగిసింది')};
 const back=btn(t('← All shops','← అన్ని షాపులు'),()=>{notice();dashboard()});
 const refresh=btn(t('Refresh status','స్థితి చూడండి'),()=>run(sync));refresh.id='refreshStation';
 const top=el('div',[back,refresh],'row');
 const status=el('div',null,'atm-readout');
 const heading=el('div',[el('small','MAHESH XEROX   /   SRISAILAM'),el('h1',t('Print ATM','ప్రింట్ ATM')),el('div','Q12  ·  A4  ·  '+t('B&W, single side','నలుపు తెలుపు, ఒక వైపు')+'  ·  ₹2  ·  UPI')]);
 const hero=el('section',[heading,status],'stationHero');
 const details=el('p',null,'muted');
 const summaryBox=el('div');
 const updates=el('div');
 const conflict=el('p',null,'conflict');conflict.hidden=true;
 const form=el('form');form.id='stationSettings';
 const number=(label,id,count,value)=>select(label,id,Array.from({length:count},(_,i)=>[String(i+1),String(i+1)]),String(value));
 const input=(id,label,value)=>{
  const field=el('input');Object.assign(field,{id,value,type:'time',required:true});
  return el('label',[label,field]);
 };
 const controls=el('div',[
   select(t('New QR scans','కొత్త QR స్కాన్లు'),'atmMode',modes,c.mode),
   select(t('Daily hours · IST','ప్రతి రోజు పని వేళలు · IST'),'atmSchedule',[['off',t('No time limit','సమయ పరిమితి లేదు')],['on',t('Set hours','వేళలు నిర్ణయించండి')]],c.schedule?'on':'off'),
   input('atmFrom',t('Opens','ప్రారంభం'),c.from),input('atmTo',t('Closes','ముగింపు'),c.to),
   number(t('Sheets per order · max','ఆర్డర్‌కు గరిష్ఠ షీట్లు'),'atmSheets',6,c.sheets),
   number(t('Copies · max','గరిష్ఠ కాపీలు'),'atmCopies',3,c.copies)
 ],'fields atm-fields');
 const save=el('button',t('Save ATM settings','ATM సెట్టింగులు సేవ్ చేయండి'),'primary');
 const quote=el('strong',null,'limitQuote');
 const field=id=>form.querySelector('#'+id);
 form.append(controls,quote,el('p',t('Changes apply to new scans. Active sessions and payments continue. The Windows station verifies ₹2 per sheet. Overnight hours are supported.','మార్పులు కొత్త స్కాన్లకు వర్తిస్తాయి. ప్రస్తుతం నడుస్తున్న సెషన్లు, చెల్లింపులు కొనసాగుతాయి. షీట్‌కు ₹2 అని Windows స్టేషన్ తనిఖీ చేస్తుంది. అర్ధరాత్రి దాటే వేళలనూ ఎంచుకోవచ్చు.'),'muted'),conflict,save);
 function preview(){
  const schedule=field('atmSchedule').value==='on';
  field('atmFrom').disabled=field('atmTo').disabled=!schedule;
  const total=+field('atmSheets').value;
  const copies=field('atmCopies');
  for(const o of copies.options)o.disabled=+o.value>total;
  if(+copies.value>total)copies.value=String(total);
  quote.textContent=t('Order limit','ఆర్డర్ పరిమితి')+'   ·   '+total+' × ₹2 = ₹'+total*2;
 }
 form.onchange=preview;preview();
 function description(p){
  return [words[p.mode],p.schedule?p.from+' – '+p.to+' IST':'24 h',p.sheets+' '+t('sheets','షీట్లు'),p.copies+' '+t('copies','కాపీలు')].join(' · ');
 }
 function draw(d){
  status.replaceChildren(el('b',words[d.state]||'—'),el('div',d.seen?t('Last signal','చివరి సిగ్నల్')+' · '+stamp(d.seen)+' IST':t('Start the Windows station to connect.','కనెక్ట్ కావడానికి Windows స్టేషన్ ప్రారంభించండి.')));
  if(d.seen)status.append(el('div',t('Last reported step','చివరి దశ')+' · '+(phases[d.stage]||words[d.stage]||'—')));
  status.dataset.state=d.state;
  details.textContent=t('Last checked','తనిఖీ సమయం')+' · '+stamp(Date.now())+' IST. '+t('The signal is from the station app. Check paper, ink and the output tray at the printer.','సిగ్నల్ స్టేషన్ యాప్ నుంచి వస్తుంది. పేపర్, టోనర్, ట్రేను ప్రింటర్ దగ్గర చూడండి.');
  const done=d.recent.filter(e=>e.stage==='cleared');
  const review=d.recent.filter(e=>e.stage==='review');
  summaryBox.replaceChildren(summary([[t('Queue clears','క్యూ పూర్తయినవి'),done.length],[t('Sheets in cleared jobs','క్యూ పూర్తయిన షీట్లు'),done.reduce((a,r)=>a+r.sheets,0)],[words.unpaid,d.recent.filter(e=>e.stage==='unpaid').length],[words.review,review.length]]));
  const history=d.recent.map(e=>[stamp(e.at),words[e.stage],e.sheets]);
  const titles=['IST',t('Result','ఫలితం'),t('Sheets','షీట్లు')];
  const download=btn(t('Download CSV','CSV డౌన్‌లోడ్'),()=>report('PayNPrint-ATM-Q12',[titles,...history]));
  download.disabled=!history.length;
  updates.replaceChildren(el('div',[el('h2',t('Last 50 station results','చివరి 50 స్టేషన్ ఫలితాలు')),download],'row'),
    el('p',t('Counts above cover this list only. Confirm settlements in Razorpay. For a debit or missing print check the PC journal and Razorpay before retrying.','పైన ఉన్న లెక్కలు ఈ జాబితాకు మాత్రమే. వసూళ్లకు Razorpay రిపోర్టు చూడండి. డబ్బు కట్ అయి షీట్ రాకపోతే PC రికార్డు, Razorpayలో తనిఖీ చేయండి. మళ్లీ చెల్లించవద్దు.'),'muted'),
    history.length?table(titles,history):el('p',t('Results will appear after the first station report.','మొదటి స్టేషన్ రిపోర్టు తర్వాత ఫలితాలు ఇక్కడ కనిపిస్తాయి.'),'empty'));
  if(d.revision!==data.revision){
   save.disabled=true;conflict.hidden=false;
   conflict.replaceChildren(t('Settings changed in another window. ','మరో విండోలో సెట్టింగులు మారాయి. '),btn(t('Load saved settings','తాజా సెట్టింగులు తెరవండి'),()=>stationPage(d,argumentsForPage)));
  }
 }
 const argumentsForPage={view,t,stamp,el,btn,select,table,summary,run,call,dashboard,notice};
 async function sync(){
  const current=await call('Station');
  if(view.contains(hero))draw(current);
 }
 form.onsubmit=e=>{
  e.preventDefault();
  const next={mode:field('atmMode').value,schedule:field('atmSchedule').value==='on',from:field('atmFrom').value,to:field('atmTo').value,copies:+field('atmCopies').value,sheets:+field('atmSheets').value};
  if(next.schedule&&next.from===next.to)return notice(t('Choose different opening and closing times.','ప్రారంభం, ముగింపు సమయాలు వేరుగా ఇవ్వండి.'));
  if(!confirm(t('Apply to new ATM scans?','కొత్త ATM స్కాన్లకు వర్తింపజేయాలా?')+'\n'+description(next)))return;
  run(async()=>{
   const updated=await call('StationSave',{revision:data.revision,...next});
   stationPage(updated,argumentsForPage);notice(t('ATM settings saved.','ATM సెట్టింగులు సేవ్ అయ్యాయి.'),true);
  });
 };
 const edits=el('details',[el('summary',t('ATM changes · last 25','ATM మార్పులు · చివరి 25')),
   table(['IST',t('Before','ముందు'),t('After','తర్వాత')],data.changes.map(a=>[stamp(a.at),description(a.before),description(a.after)]))],'card');
 view.replaceChildren(top,hero,details,summaryBox,el('section',[el('h2',t('Station settings','స్టేషన్ సెట్టింగులు')),form],'card'),el('section',updates,'card'),edits);
 draw(data);window.scrollTo(0,0);
 // Read only. No refresh ever writes to the form or drops an unsaved change.
 const tick=async()=>{
  if(!view.contains(hero))return;
  if(!document.hidden&&!view.inert){
   try{await sync()}catch(e){
    if(e.message==='expired')return location.reload();
    status.textContent=t('Signal unavailable','సిగ్నల్ అందలేదు');
   }
  }
  setTimeout(tick,30000);
 };
 setTimeout(tick,30000);
}
