import {openFile,drawSheet} from './renderer.js';
const $=id=>document.getElementById(id),set=(id,v)=>$(id).textContent=v,t=(a,b)=>te?a:b;
let suffix='',paused=false;
let checkout='',mode='',deadline=0,recovered=false;
let limits={sheets:6,copies:3};
let te=new URLSearchParams(location.search).get('lang')!=='en',key='',state='checking',timer=0,doc=null,frames=[],shown=0,requested=0,badPage=0,adjusted=false,filename='',loading=false,pressed=false,issue='',seq=0;
import {gate,request,guide} from './relay.js';
const entry=gate;
const sessionName='pnp-session:'+entry;
try{key=sessionStorage.getItem(sessionName)||''}catch{}
function fillRange(){
 const start=Number($('page').value);
 const available=Math.min(5,limits.sheets,doc.count-start+1);
 $('end').replaceChildren(...Array.from({length:available},(_,i)=>new Option(String(start+i),String(start+i))));
 $('pagebox').parentElement.hidden=doc.count===1;
}
function boundSets(){
 const pages=Number($('end').value)-Number($('page').value)+1;
 for(const o of $('copies').options)o.disabled=Number(o.value)>limits.copies||pages*Number(o.value)>limits.sheets;
 if(pages*Number($('copies').value)>limits.sheets||Number($('copies').value)>limits.copies){$('copies').value='1';adjusted=true}
}
function showFrame(n){
 if(loading||pressed||state!=='ready'||n<0||n>=frames.length)return;
 const c=$('preview').getContext('2d',{alpha:false});
 const image=c.createImageData(1600,2264),b=frames[n].packet;
 for(let i=8,j=0;i<b.length;i++){
  const left=255-(b[i]>>4)*17,right=255-(b[i]&15)*17;
  image.data[j++]=left;image.data[j++]=left;image.data[j++]=left;image.data[j++]=255;
  image.data[j++]=right;image.data[j++]=right;image.data[j++]=right;image.data[j++]=255;
 }
 c.putImageData(image,0,0);shown=n;
 paint();
}
function message(){
 const texts={
  size:t('10 MB లోపు ఫైల్ ఎంచుకోండి. ఫొటో పరిమితి 32 మెగాపిక్సెల్స్.','Choose a file up to 10 MB. Photo limit is 32 megapixels.'),
  pages:t('100 పేజీలలోపు ఫైల్ వాడండి.','Choose a document with up to 100 pages.'),
  blank:t('పేజీ ఖాళీగా కనిపిస్తోంది. వేరే పేజీ లేదా ఫైల్ ఎంచుకోండి.','The page appears blank. Choose a different page or file.'),
  dark:t('పేజీ చాలా నల్లగా ఉంది. వేరే పేజీ లేదా ఫైల్ ఎంచుకోండి.','Page too dark. Choose a different page or file.'),
  office:t('ఈ ఆఫీస్ ఫైల్ తెరవలేకపోయాం. PDFగా సేవ్ చేసి ప్రయత్నించండి.','Unable to convert this Office file. Try saving a PDF from the original app.'),
  format:t('PDF, Word, Excel, PowerPoint, JPG లేదా PNG ఎంచుకోండి.','Choose PDF, Word, Excel, PowerPoint, JPG or PNG.'),
  rejected:t('పేజీని కంప్యూటర్ స్వీకరించలేదు. ప్రింట్ పంపలేదు. వేరే పేజీ ఎంచుకోండి.','The PC rejected the page before printing. Choose a different page.')
 };
 return texts[issue]||t('ఫైల్ చదవలేకపోయాం. పాస్‌వర్డ్ లేని సరైన ఫైల్ ఎంచుకోండి.','Unable to read the file. Choose a valid, unlocked file.');
}
function paint(){
 if(!gate){guide(te);return}
 $('orderUI').hidden=false;
 const stage=state==='submitted'||state==='cleared'?2:['creating','payment','progress','unpaid'].includes(state)?1:0;
 $('progressSteps').querySelectorAll('span').forEach((s,i)=>{
   s.textContent=(i+1)+'  '+(te?['ఫైల్','UPI','ప్రింట్']:['File','UPI','Print'])[i];
   s.dataset.progress=i<stage||state==='cleared'?'done':i===stage?'here':'later';
 });
 const ready=state==='ready'&&!pressed,ok=ready&&!!doc&&frames.length>0&&!loading&&!issue;
 document.documentElement.lang=te?'te':'en';
 set('lang',t('English','తెలుగు'));set('local','Q12');
 set('privacy',t('పేమెంట్‌కు ముందు షాపు పేరు, మొత్తం చూడండి.','Check shop name and amount before payment.'));
 $('leave').hidden=!ready||loading||pressed;
 set('leave',t('ఈ సెషన్ వదిలేయండి','Release session'));
 $('pick').hidden=!ready||!!doc||loading;
 $('options').hidden=!ready||!doc;
 $('proof').hidden=!ok;
 $('print').disabled=!ok;
 $('tone').disabled=$('page').disabled=$('end').disabled=$('copies').disabled=$('change').disabled=loading;
 set('choose',t('ఫైల్ ఎంచుకోండి','Choose a file'));
 set('change',t('ఫైల్ మార్చండి','Change file'));
 set('filename',filename||t('నమూనా PDF','Sample PDF'));
 set('pageLabel',t('మొదటి పేజీ','From page'));
 set('endLabel',t('చివరి పేజీ','Through page'));
 set('copiesLabel',t('కాపీలు','Copies'));
 if(ok){
  const count=frames.length, sets=Number($('copies').value), start=Number($('page').value);
  const order=Array.from({length:count*sets},(_,i)=>start+i%count);
  set('summary',count+' × '+sets+' = '+order.length+t(' షీట్లు',' A4 sheet'+(order.length===1?'':'s')));
  set('order',t('క్రమం  ','Order  ')+order.join(' → '));
  $('pager').hidden=count===1;$('back').disabled=shown===0;$('next').disabled=shown===count-1;
  $('back').setAttribute('aria-label',t('ముందు పేజీ','Previous page'));$('next').setAttribute('aria-label',t('తర్వాతి పేజీ','Next page'));
  set('current',t('పేజీ ','Page ')+(start+shown)+' / '+doc.count);
 }
 set('toneLabel',t('ప్రింట్ విధానం','Print mode'));
 $('tone').options[0].textContent=t('గ్రే షేడ్లు','Grayscale');
 $('tone').options[1].textContent=t('ముదురు అక్షరాలు','Dark text');
 set('zoom',$('sheetView').classList.contains('big')?t('చిన్నగా','Shrink'):t('పెద్దగా','Enlarge'));
 const live=mode==='live-upi';
 const show=live&&state==='payment'&&!!checkout&&deadline>Date.now()&&(!paused&&/^https:\/\/rzp\.io\/(?:[a-zA-Z0-9_-]+\/)?[a-zA-Z0-9_-]{1,128}$/.test(checkout));
 $('pay').hidden=!show;
 if(show)$('pay').href=checkout;else $('pay').removeAttribute('href');
 set('detail',[adjusted?t('షీట్ల పరిమితి వల్ల కాపీల సంఖ్యను 1కి మార్చాం. పైన మొత్తం చూడండి.','Copies reset to 1 to stay within the order limit. Check the total above.'):'',doc?.office?t('ఆఫీస్ ఫైల్‌లో అమరిక మారవచ్చు. అక్షరాలు, పట్టికలు సరిగా ఉన్నాయో చూడండి.','Office layout may vary. Check the text and tables.'):'',
  frames.some(f=>f.reduced)?t('వివరాలు తగ్గించాం. పెద్దగా చేసి చూడండి.','Detail reduced. Enlarge to check.'):''].filter(Boolean).join(' '));
 let tone='info',title=t('తనిఖీ జరుగుతోంది…','Checking…'),tip='',note='';
 if(ready&&loading){
  title=t('పేజీ సిద్ధమవుతోంది…','Preparing the page…');tip=t('ఫైల్‌ను ఫోన్‌లోనే తెరుస్తున్నాం.','Opening your file on this phone.');
 }else if(ready&&issue){
  tone='warn';title=t('ప్రింట్ పంపలేదు','No print sent');tip=(badPage?t('పేజీ ','Page ')+badPage+' · ':'')+message();
 }else if(ok){
  title=t('ప్రింట్ ప్రివ్యూ','Print preview');tip=t('A4 · ఒక వైపు · నలుపు తెలుపు. గరిష్ఠ పేజీలు '+Math.min(5,limits.sheets)+' · కాపీలతో కలిపి గరిష్ఠ షీట్లు '+limits.sheets+'.','A4 · One side · B&W. Max consecutive pages '+Math.min(5,limits.sheets)+' · Max sheets including copies '+limits.sheets+'.');
  note=t('ఫోన్‌లో ఒక్కసారి నొక్కండి. కంప్యూటర్ దగ్గర మళ్లీ అనుమతి అవసరం లేదు.','Tap once. No confirmation at the PC.');
 }else if(ready){
  title=t('ఏ ఫైల్ ప్రింట్ చేయాలి?','What would you like to print?');
  tip='PDF · Word · Excel · PowerPoint · JPG · PNG';
  note=t('10 MB వరకు ఒక ఫైల్ ఎంచుకోండి. ఎంచుకున్న పేజీలు మాత్రమే కంప్యూటర్‌కు వెళ్తాయి.','Choose one file up to 10 MB. Only selected pages go to the PC.');
 }else if(state==='creating'||state==='payment'||state==='cleared'||state==='unpaid'){
  tone=state==='unpaid'?'warn':'info';
 }else if(state==='waiting'){
  title=t('ప్రింటర్‌కు కనెక్ట్ అవుతోంది','Connecting to the printer');
  tip=t('కొన్ని సెకన్లు వేచి ఉండండి. స్పందన లేకపోతే సిబ్బందిని అడగండి.','Allow a few seconds. If there is no response, ask the operator.');
 }else if(state==='released'){
  title=t('సెషన్ ముగిసింది','Session released');tip=t('ప్రింట్ పంపలేదు.','No print sent.');
 }else if(state==='hold'){
  tone='warn'; title=t('ప్రింటర్ అందుబాటులో లేదు','Printer unavailable');tip=t('కంప్యూటర్‌లో స్థితి చూడండి.','Check the station display.');
 }else if(state==='standby'){
  title=t('ప్రింటర్ కోసం వేచి ఉండండి','Waiting for printer');tip=t('సిద్ధమైన తర్వాత ఫైల్ ఎంపిక ఆటోమేటిక్‌గా వస్తుంది. మళ్లీ స్కాన్ చేయాల్సిన అవసరం లేదు.','File selection appears automatically once ready. No need to scan again.');
 }else if(state==='progress'){
  title=t('ప్రింటర్‌కు పంపుతున్నాం…','Sending to printer…');tip=t('వేచి ఉండండి. మళ్లీ పంపకండి.','Please wait. Do not resend.');
 }else if(state==='submitted'){
  tone='good';title=t('ప్రింట్ క్యూకు పంపాం','Sent to print queue');tip=t('ట్రేలో మీరు ఎంచుకున్న షీట్లు వచ్చాయో చూడండి.','Check the tray for all selected sheets.');
  note=t('పేపర్ రాకపోతే PCలో ఫలితం చూడండి. మళ్లీ పంపకండి.','If there is no paper, check the PC result. Do not resend.');
 }else if(state==='stop'){
  tone='warn';title=t('ప్రింట్ పంపలేదు','No print sent');tip=t('కంప్యూటర్‌లో సూచనలు చూడండి.','Check the PC for details.');
 }else if(state!=='checking'){
  tone='warn';title=t('కంప్యూటర్‌లో స్థితి చూడండి','Check the PC status');
  tip=pressed||state==='review'?t('పేపర్, క్యూ చూడండి. మళ్లీ పంపకండి.','Check the tray and queue. Do not resend.'):t('QR గడువు, Wi-Fi కనెక్షన్ చూడండి. ఇప్పటికే పంపితే మళ్లీ పంపకండి.','Check Wi-Fi and QR expiry. Do not resend a prior job.');
 }
 $('left').hidden=state!=='payment'||!deadline;
 if(!$('left').hidden)set('left',t('మిగిలిన సమయం · ','Time remaining · ')+Math.max(0,Math.ceil((deadline-Date.now())/1000))+' s');
 if(state==='cleared'){
  tone='good';title=t('Windows క్యూ ఖాళీ అయింది','Windows queue cleared');
  tip=t('ప్రింటర్ ట్రేలో అన్ని షీట్లూ చూడండి. మళ్లీ చెల్లించవద్దు.','Check the printer tray. Do not pay again.');
  note=t('తదుపరి కస్టమర్ స్క్రీన్‌పై కొత్త QR వాడవచ్చు.','The next customer can scan the new QR on the screen.');
 }
 $('receipt').hidden=!requested||!['creating','payment','progress','submitted','cleared','verified','unpaid'].includes(state);
 set('receipt',t('ఎంచుకున్న షీట్లు · ','Selected sheets · ')+requested);
 if(live&&state==='review'){title=t('కంప్యూటర్‌లో స్థితి చూడండి','Check station status');tip=t('మళ్లీ చెల్లించవద్దు. ప్రింట్ మళ్లీ పంపవద్దు.','Do not pay or submit again.')}
 document.body.classList.toggle('live',live);
 if(live){
   const price=2*requested,code=suffix?'  •  '+suffix.toUpperCase():'';
   set('local',t('LIVE UPI · షీట్‌కు ₹2','LIVE UPI · ₹2 per sheet'));
   set('privacy',t('ఎంచుకున్న పేజీలు ఎన్‌క్రిప్ట్ చేసి షాపు PCకి పంపుతాం. బదిలీ పూర్తికాకపోతే ఎన్‌క్రిప్ట్ చేసిన కాపీలు క్లౌడ్‌లో ఒక రోజు వరకు ఉండవచ్చు.','Selected pages are encrypted for the shop PC. Interrupted transfers can leave encrypted copies in temporary storage for up to one day.'));
   if(ready&&!issue&&!loading){
    note=t('ఒక్కో A4 షీట్‌కు ₹2. నిజమైన చెల్లింపు నిర్ధారణ కాగానే ప్రింట్ వస్తుంది.','₹2 per A4 sheet. A verified real payment triggers printing.');
    if(ok){
     const total=2*frames.length*Number($('copies').value);
     set('summary',$('summary').textContent+'  ·  ₹'+total);
     set('print',t('UPI చెల్లింపుకు వెళ్లండి · ₹','Continue to UPI · ₹')+total);
    }
   }
   if(state==='creating'||state==='progress'){
    title=t('ఆర్డర్ తనిఖీ జరుగుతోంది…','Checking your order…');tip=t('దయచేసి వేచి ఉండండి. మళ్లీ పంపకండి.','Please wait. Do not submit again.');
   }
   if(state==='payment'){
    title=show?t('UPIతో చెల్లించండి','Pay by UPI'):t('చెల్లింపు తనిఖీ','Checking payment');
    tip=show?t('Razorpayలో UPI ఎంచుకుని PhonePe లేదా Google Payతో చెల్లించండి.','Choose UPI in Razorpay, then PhonePe or Google Pay.'):t('చెల్లింపు స్థితి కోసం PC చూడండి. మళ్లీ చెల్లించకండి.','Check the PC for payment status. Do not pay again.');
    note=t('షాపు పేరు, ఆర్డర్ కోడ్, మొత్తం సరిచూసుకోండి. UPI PIN మీ పేమెంట్ యాప్‌లోనే ఇవ్వండి. డబ్బు కట్ అయితే మళ్లీ చెల్లించకండి.','Check merchant, order code and amount. Use your PIN only in your UPI app. Never pay again after a debit.');
    set('pay',t('UPIతో చెల్లించండి · ₹','Pay by UPI · ₹')+price+' ↗');
   }
   if(requested)set('receipt',requested+(requested===1?t(' షీట్ × ₹2 = ₹',' sheet × ₹2 = ₹'):t(' షీట్లు × ₹2 = ₹',' sheets × ₹2 = ₹'))+price+code);
   if(state==='review'||state==='lost'||state==='hold'||state==='closed'){
    tone='warn';title=t('షాపు సిబ్బందిని అడగండి','Ask the operator');tip=t('మళ్లీ చెల్లించకండి. ప్రింట్ మళ్లీ పంపకండి.','Do not pay or submit again.');note='';
   }
   if(state==='unpaid'){title=t('చెల్లింపు లింక్ ముగిసింది','Checkout closed');tip=t('ప్రింట్ పంపలేదు. డబ్బు కట్ అయితే షాపు సిబ్బందిని అడగండి.','No print was sent. If debited, speak to the operator.')}
 }
 if((state==='lost'||state==='closed')&&!pressed){title=t('సెషన్ అందుబాటులో లేదు','Session unavailable');tip=t('చెల్లించి ఉంటే మళ్లీ చెల్లించకండి. స్క్రీన్‌పై QR చూడండి లేదా సిబ్బందిని అడగండి.','Do not pay twice. Check the QR at the station or ask the operator.');note=''}
 if(state==='paused'){tone='warn';title=t('కొత్త స్కాన్లు ఆపివేశారు','New scans paused');tip=t('పని వేళలు లేదా పేపర్ కోసం షాపు సిబ్బందిని అడగండి.','Ask staff about availability or opening hours.');note=''}
 document.body.dataset.kind=tone;set('status',title);set('tip',tip);set('note',note);
}
function erase(){
 for(const frame of frames)frame.packet.fill(0);frames=[];shown=0;
 $('preview').width=1600;$('sheetView').classList.remove('big');
}
function forget(){
 erase();const old=doc;doc=null;filename='';$('file').value='';$('page').replaceChildren();$('end').replaceChildren();old?.close();
}
async function select(file){
 if(loading||pressed||state!=='ready')return;
 loading=true;issue='';badPage=0;requested=0;adjusted=false;forget();paint();
 try{
  const next=await openFile(file);
  if(state!=='ready'){next.close();return}
  doc=next;filename=file?.name||'';
  $('page').replaceChildren(...Array.from({length:doc.count},(_,i)=>new Option((i+1)+' / '+doc.count,String(i+1))));
  $('tone').value='normal';$('copies').value='1';fillRange();boundSets();
 }catch(e){issue=e.message||'invalid'}
 finally{loading=false}
 if(doc)await render();else paint();
}
async function render(){
 if(loading||!doc||pressed||state!=='ready')return;
 loading=true;issue='';badPage=0;erase();boundSets();paint();
 const source=doc, first=Number($('page').value),last=Number($('end').value);
 const tone=$('tone').value==='strong';
 let current=first;
 try{
   if(first<1||last<first||last>doc.count||last-first>=5)throw Error('pages');
   for(;current<=last;current++){
    const result=await drawSheet(source,current,$('preview'),tone);
    if(doc!==source||state!=='ready'){result.packet.fill(0);erase();return}
    frames.push(result);
   }
 }catch(e){erase();badPage=current;issue=e.message||'invalid'}
 finally{loading=false;if(frames.length>1)showFrame(0);else paint()}
}
async function update(send=false){
 if(send&&(state!=='ready'||pressed||loading||!frames.length||issue))return;
 const ticket=++seq;clearTimeout(timer);
 const headers={'X-Page-Key':key};
 let body;
 if(send){
   const sets=Number($('copies').value);
   if(![1,2,3].includes(sets)||frames.length>5||sets>limits.copies||frames.length*sets>limits.sheets){paint();return}
   requested=frames.length*sets;pressed=true;state='progress';
   headers['X-PNP-Copies']=String(sets);
   if(mode==='live-upi')headers['X-Quoted-Paise']=String(requested*200);
   headers['Content-Type']='application/octet-stream';
   body=new Blob(frames.map(f=>f.packet),{type:headers['Content-Type']});
   forget();paint();
 }
 try{
   const res=await request(send?'submit':'status',key,body,Number(headers['X-PNP-Copies']),Number(headers['X-Quoted-Paise']));
   if(ticket!==seq)return;
   if(send&&res.status===422){
    pressed=false;state='ready';requested=0;issue='rejected';
   }else{
    if(!res.ok)throw Error();
    const info=await res.json();if(ticket!==seq)return;
    if(info.limits)limits=info.limits;
    suffix=info.suffix||suffix;paused=!!info.paused;requested=info.sheets||requested;state=info.state;mode=info.mode||'free';deadline=info.deadline||0;
    if(info.state==='payment')checkout=info.checkout||'';
    // A reload may land during link creation. Rejoin once as the owner
    // to recover the link without resubmitting the upload.
    if(state==='payment'&&!paused&&!checkout&&key&&!recovered){
      recovered=true;return enter()
    }
    if(state!=='payment')checkout='';
   }
 }catch{
   if(ticket!==seq)return;
   state='lost';checkout='';
 }finally{body=null}
 if(state!=='ready'&&doc)forget();
 if(['cleared','verified','unpaid'].includes(state))clearStored();
 if((state==='submitted'&&mode!=='free')||state==='standby'||state==='progress'||state==='creating'||state==='payment'||(state==='ready'&&!pressed))timer=setTimeout(()=>update(),state==='ready'?10000:2500);
 paint();
}
$('choose').onclick=$('change').onclick=()=>$('file').click();
$('file').onchange=()=>{const f=$('file').files[0];if(f)select(f)};

$('page').onchange=()=>{if(doc&&!loading){adjusted=false;fillRange();render()}};
$('end').onchange=$('tone').onchange=render;
$('copies').onchange=()=>{adjusted=false;boundSets();paint()};
$('back').onclick=()=>showFrame(shown-1);
$('next').onclick=()=>showFrame(shown+1);
$('sheetView').onclick=()=>{$('sheetView').classList.toggle('big');paint()};
$('lang').onclick=()=>{te=!te;paint()};
$('print').onclick=e=>{if(e.isTrusted)update(true)};
window.addEventListener('pagehide',()=>{++seq;clearTimeout(timer);forget()});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
function clearStored(){try{sessionStorage.removeItem(sessionName)}catch{}}
async function enter(leave=false){
 const ticket=++seq;clearTimeout(timer);
 if(leave){forget();state='checking';paint()}
 try{
  const r=await request(leave?'leave':'claim',key);
  if(!r.ok)throw Error();
  const v=await r.json();if(ticket!==seq)return;
  if(v.limits)limits=v.limits;
  suffix=v.suffix||suffix;requested=v.sheets||requested;state=v.state;mode=v.mode;deadline=v.deadline||0;
  if(['payment','creating','progress','submitted'].includes(state)&&key){
   pressed=true;checkout=v.checkout||'';paint();return update()
  }
  if(['cleared','verified','unpaid'].includes(state))clearStored();
  if(state==='ready'){
   if(!/^[a-f0-9]{64}$/.test(v.key))throw Error();
   key=v.key;try{sessionStorage.setItem(sessionName,key)}catch{}
   return update();
  }
  if(state==='released'){key='';try{sessionStorage.removeItem(sessionName)}catch{}}
  if(state==='waiting')timer=setTimeout(()=>enter(),2500);
 }catch(error){if(ticket!==seq)return;state=error.message==='paused'?'paused':'lost'}
 paint()
}
$('leave').onclick=()=>{if(state==='ready'&&!loading&&!pressed)enter(true)};
document.addEventListener('visibilitychange',()=>{if(gate&&!document.hidden&&key&&['payment','submitted'].includes(state))update()});
if(gate)setInterval(()=>{
 if(state!=='payment'||!deadline||document.hidden)return;
 const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000));
 if(!seconds&&!$('pay').hidden){checkout='';paint()}
 set('left',t('మిగిలిన సమయం · ','Time remaining · ')+seconds+' s');
},1000);
paint();if(gate)enter();
