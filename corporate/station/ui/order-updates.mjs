// Keep outgoing messages independent of customer and shop data other than the
// public order reference and the verified state. Never serialize a job object.
const messages={
  waiting:['Your order is in the queue. Please wait for the pickup update.','మీ ఆర్డర్ క్యూలో ఉంది. ప్రింట్లు సిద్ధమయ్యే వరకు వేచి ఉండండి.'],
  printing:['Your order is being processed. We will check the prints before pickup.','మీ ఆర్డర్‌పై పని జరుగుతోంది. ప్రింట్లు పరిశీలించాక తీసుకోవచ్చు.'],
  ready:['Your prints are ready for pickup. If you have a pickup PIN, show it only at the counter.','మీ ప్రింట్లు సిద్ధంగా ఉన్నాయి. కౌంటర్‌లో తీసుకోండి. పికప్ పిన్ ఉంటే అక్కడే చూపించండి.'],
  collected:['Your order has been collected. Thank you.','మీ ఆర్డర్ తీసుకున్నారు. ధన్యవాదాలు.'],
  cancelled:['Your order was cancelled. Please contact the shop if you have any questions.','మీ ఆర్డర్ రద్దయింది. వివరాలకు షాపును సంప్రదించండి.'],
};
export function updateText({ref,status},telugu,ask=false){
  if(typeof ref!=='string'||!/^PN-[A-F0-9]{12}$/.test(ref)||typeof status!=='string'||!Object.hasOwn(messages,status))throw Error('details');
  const body=ask?['Could you please check my order status?','దయచేసి నా ఆర్డర్ స్థితి చెప్పగలరా?']:messages[status];
  return 'PayNPrint · '+ref+'\n'+body[telugu?1:0];
}
export function updateURL(job,telugu,ask=false){
  return 'https://wa.me/?text='+encodeURIComponent(updateText(job,telugu,ask));
}
export const closedOrder=job=>['collected','cancelled'].includes(job?.status);
export const localTime=ms=>new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:'Asia/Kolkata'}).format(ms)+' IST';

// This dialog is built locally. Only a direct click opens the external service.
// The customer inquiry and the shop update have different, fixed wording.
export function previewUpdate({ref,status},telugu,ask=false){
  const current={ref,status};
  updateText(current,telugu,ask);
  if(document.getElementById('orderMessage'))return;
  const dialog=document.createElement('dialog');
  dialog.id='orderMessage';dialog.setAttribute('aria-labelledby','updateTitle');
  const make=(tag,parent,cls)=>{
    const e=document.createElement(tag);
    if(cls)e.className=cls;
    if(tag==='button')e.type='button';
    parent.append(e);
    return e;
  };
  const top=make('div',dialog,'messageHead');
  const title=make('h2',top);title.id='updateTitle';
  const close=make('button',top,'messageClose');
  close.textContent='×';close.autofocus=true;close.onclick=()=>dialog.close();
  const preview=make('p',dialog,'messageBody');preview.tabIndex=0;
  const toggle=make('button',dialog,'messageLanguage');
  const tip=make('p',dialog,'messageTip');
  const actions=make('div',dialog,'messageActions');
  const copy=make('button',actions,'messageCopy');
  const open=make('button',actions,'messageOpen');
  const note=make('p',dialog,'messageFeedback');note.setAttribute('role','status');
  const expires=Date.now()+60000;
  let expired=false;
  const t=(a,b)=>telugu?b:a;
  function expire(){
    if(ask||Date.now()<expires&&!expired)return false;
    expired=true;
    copy.disabled=open.disabled=true;
    note.textContent=t('Close and reopen this preview to check the latest status.','తాజా స్థితి కోసం ఈ విండో మూసి మళ్లీ తెరవండి.');
    return true;
  }
  function paint(){
    dialog.lang=telugu?'te':'en';
    close.setAttribute('aria-label',t('Close','మూసివేయండి'));
    title.textContent=t('WhatsApp preview','WhatsApp ప్రివ్యూ');
    preview.textContent=updateText(current,telugu,ask);
    toggle.textContent=telugu?'English':'తెలుగు';
    tip.textContent=ask?t('Select the shop in WhatsApp. Check the contact before sending. Keep your private tracking link and codes to yourself.','WhatsAppలో షాపు నంబర్ ఎంచుకోండి. పంపే ముందు నంబర్ సరిచూడండి. ట్రాకింగ్ లింక్, కోడ్‌లు రహస్యంగా ఉంచండి.'):
      t('Choose the correct customer in WhatsApp and check the message before sending. Only contact customers who agreed to receive updates.','WhatsAppలో సరైన కస్టమర్‌ను ఎంచుకుని మెసేజ్ సరిచూసి పంపండి. అప్‌డేట్లకు అంగీకరించిన వారికే పంపండి.');
    copy.textContent=t('Copy text','కాపీ చేయండి');
    open.textContent=t('Open WhatsApp ↗','WhatsApp తెరవండి ↗');
    note.textContent='';expire();
  }
  toggle.onclick=()=>{telugu=!telugu;paint();};
  copy.onclick=async()=>{
    if(expire())return;
    try{
      await navigator.clipboard.writeText(preview.textContent);
      if(!expire())note.textContent=t('Copied','కాపీ అయింది');
    }catch{
      const range=document.createRange();range.selectNodeContents(preview);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
      note.textContent=t('Copy the selected message.','ఎంచుకున్న మెసేజ్ కాపీ చేయండి.');
    }
  };
  open.onclick=()=>{
    if(expire())return;
    window.open(updateURL(current,telugu,ask),'_blank','noopener,noreferrer');
    note.textContent=t('Check the recipient and press Send in WhatsApp. If it did not open, use Copy text.','WhatsAppలో ఎవరికి పంపుతున్నారో చూసి Send నొక్కండి. తెరుచుకోకపోతే మెసేజ్ కాపీ చేయండి.');
  };
  const timeout=ask?0:setTimeout(expire,60010);
  const dismiss=()=>{if(dialog.open)dialog.close();};
  dialog.onclose=()=>{
    clearTimeout(timeout);window.removeEventListener('pagehide',dismiss);dialog.remove();
  };
  window.addEventListener('pagehide',dismiss);
  document.body.append(dialog);paint();dialog.showModal();
}

// One outstanding request per watcher. Back off on failure and stop timers
// while hidden. The caller also checks identity before applying a response.
export function visibleWatch({enabled,run,interval=30000,doc=document,clock=globalThis}){
  let timer=null,running=false,failures=0,disposed=false,immediate=false;
  function cancel(){if(timer!==null)clock.clearTimeout(timer);timer=null;}
  function schedule(soon=false){
    cancel();
    if(disposed||doc.hidden||!enabled())return;
    if(running){immediate=immediate||soon;return;}
    timer=clock.setTimeout(tick,soon?0:interval*Math.pow(2,Math.min(3,failures)));
  }
  async function tick(){
    timer=null;
    if(disposed||doc.hidden||running||!enabled())return;
    running=true;
    try{failures=await run()===false?failures+1:0;}catch{failures++;}
    finally{running=false;const soon=immediate;immediate=false;schedule(soon);}
  }
  const visibility=()=>{schedule(true);};
  doc.addEventListener('visibilitychange',visibility);
  return {schedule,cancel,reset(soon=false){failures=0;schedule(soon);},
    dispose(){disposed=true;cancel();doc.removeEventListener('visibilitychange',visibility);}};
}
