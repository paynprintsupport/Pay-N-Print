const labels = {
  paymentTestTitle:['Razorpay connection','Razorpay connection'],
  paymentTestHint:['Test credentialsని read-only API ద్వారా తనిఖీ చేయండి. పేమెంట్ సృష్టించబడదు.','Check the test credentials using a read-only API call. No payment is created.'],
  paymentTestCheck:['Razorpay కనెక్షన్ తనిఖీ','Check Razorpay connection'],
  paymentTestMissing:['Payment credentials ఇంకా ఏర్పాటు కాలేదు. పేమెంట్లు నిలిపివేయబడ్డాయి.','Payment credentials are not configured. Payments are disabled.'],
  paymentTestVerified:['Test API credentials పనిచేస్తున్నాయి. Webhook delivery మరియు print పరీక్ష ఇంకా అవసరం.','Test API credentials verified. Webhook delivery and printing still need testing.'],
  paymentTestFailed:['Test credentials లేదా Razorpay API కనెక్షన్‌ను నిర్ధారించలేకపోయాము.','Test credentials or Razorpay API connection could not be verified.'],

  readinessChecking:['ప్రింటర్ అందుబాటులో ఉందో చూస్తున్నాము…','Checking printer availability…'],
  readinessOffline:['ప్రింటర్ కనెక్ట్ కాలేదు. ఫైళ్లు ఇంకా పంపవద్దు.','Printer is offline. Do not upload files yet.'],
  readinessBusy:['ప్రింటర్ ప్రస్తుతం సిద్ధంగా లేదు. దయచేసి వేచి ఉండండి.','Printer is busy or not ready. Please wait.'],
  readinessReview:['ప్రింటర్‌కు షాప్ సహాయం అవసరం.','Printer requires shop assistance.'],
  readinessConverter:['A4 కన్వర్టర్ ఇంకా సిద్ధంగా లేదు.','A4 converter is not ready yet.'],
  readinessReady:['ప్రింటర్ మరియు A4 కన్వర్టర్ సిద్ధంగా ఉన్నాయి.','Printer and A4 converter are ready.'],
  readinessPayment:['Razorpay సెటప్ ఇంకా పెండింగ్. ఇప్పుడే పేమెంట్ సాధ్యం కాదు.','Razorpay setup is pending. Payment is not available.'],
  readinessLive:['UPI చెల్లింపు ధృవీకరించిన తరువాత మాత్రమే ప్రింట్.','Printing begins only after verified UPI payment.'],
  readinessTest:['Test payment మాత్రమే; అసలు సొమ్ము చెల్లించవద్దు.','Test payment only; no real money.'],
  readinessUnavailable:['ప్రస్తుత printer స్థితిని నిర్ధారించలేకపోయాము. మళ్లీ తనిఖీ చేయండి.','Could not verify printer status. Check again.'],
  readinessRefresh:['ప్రింటర్ స్థితి మళ్లీ తనిఖీ','Check printer again'],
  stationOffline:['కనెక్ట్ కాలేదు','Offline'],
  stationNotPaired:['Pair కాలేదు','Not paired'],
  stationBusy:['కనెక్ట్ అయింది · సిద్ధంగా లేదు','Connected · not ready'],
  stationOnline:['Online / Ready','Online / ready'],
  stationConverter:['Converter','Converter'],
  stationReady:['Ready','Ready'], stationNotReady:['Not ready','Not ready'],
  stationPending:['Pending','Pending'],

  agentSetup: ["ZIP డౌన్‌లోడ్ చేసి Extract చేయండి. ఏజెంట్ కనెక్షన్ ఫైల్ డౌన్‌లోడ్ చేసి, 1-CONNECT-PRINTER.cmd రన్ చేయండి. తర్వాత 2-START-AGENT.cmd రన్ చేసి ప్రింటర్ స్థితి చూడండి.", "Download and extract the ZIP. Download the pairing file, run 1-CONNECT-PRINTER.cmd, then 2-START-AGENT.cmd and check printer status."],
  qrNote: ["LIVE షాప్ తయారయ్యే వరకు శాశ్వత QR స్టిక్కర్లు ప్రింట్ చేయవద్దు. WhatsApp QR చాట్‌తో పాటు print link ఉన్న సందేశాన్ని తెరుస్తుంది; auto-reply ఇంకా కనెక్ట్ కాలేదు.", "Use these QR codes for this data environment; do not print permanent stickers before the live shop is provisioned. WhatsApp opens a chat with a prefilled print link; automatic reply is not yet connected."],
  pilotNotice: ["పరీక్షా వెర్షన్ · నిజమైన కస్టమర్ ఫైళ్లు లేదా పేమెంట్లు చేయవద్దు.", "Pilot preview · Do not upload real customer files or make real payments."],
  adminTitle: ['సూపర్ అడ్మిన్ డ్యాష్‌బోర్డ్', 'Super Admin Dashboard'], adminRole: ['సూపర్ అడ్మిన్', 'Super Admin'], ownerRole: ['షాప్ యజమాని', 'Shop Owner'],
  relayLimit:['పైలట్: ఒక్కో ఫైల్ 10 MB; మొత్తం 25 MB గరిష్ఠం.','Limit: 10 MB per file; 25 MB per order.'], stationConversion:['షాపు PCలో A4 ఫైల్ సిద్ధమవుతోంది. ఇంకా పేమెంట్ ప్రారంభం కాలేదు.','Preparing A4 files at the shop PC. No payment requested yet.'], conversionFailed:['ఫైల్ కన్వర్షన్ విఫలమైంది లేదా గడువు ముగిసింది. ఎటువంటి పేమెంట్ జరగలేదు.','Conversion failed or timed out. No payment was requested.'],
  chooseFiles:['ఫైళ్లు ఎంచుకోండి','Choose files'], supported:['PDF, Office, JPG, PNG తదితర ఫార్మాట్లు · ప్రతి ఫైల్ 50 పేజీల వరకు · A4','PDF, Office, JPG, PNG and more · up to 50 pages per file · A4'],
  browse:['ఫైళ్లు ఎంచుకోవడానికి ఇక్కడ నొక్కండి','Tap to browse files'], uploadNow:['అప్‌లోడ్ చేయండి','Upload files'],
  options:['ప్రింట్ సెట్టింగులు','Print options'], copies:['కాపీలు','Copies'], mode:['ప్రింట్ రకం','Print mode'], pages:['పేజీలు','pages'],
  confirmOptions:['ధర నిర్ధారించండి','Confirm print options'], payment:['పేమెంట్','Payment'], total:['మొత్తం','Total'], payUpi:['UPI ద్వారా చెల్లించండి','Pay with UPI'],
  progressTitle:['ప్రింట్ ప్రోగ్రెస్','Print progress'], stageScan:['QR','QR'], stageUpload:['ఫైళ్లు','Files'], stagePay:['పేమెంట్','Payment'], stagePrint:['ప్రింట్','Print'], stageDone:['పూర్తి','Done'],
  readyPayment:['చెల్లింపుకు సిద్ధం','Ready for payment'], waitingPayment:['పేమెంట్ నిర్ధారణ కోసం వేచి ఉంది…','Waiting for verified payment…'], paidQueued:['పేమెంట్ నిర్ధారించబడింది; ప్రింటర్ కోసం వేచి ఉంది.','Payment verified; waiting for printer.'],
  printing:['ప్రింటింగ్ జరుగుతోంది…','Printing in progress…'], complete:['ప్రింట్ క్యూ పూర్తయింది. మీ ప్రింట్లను తీసుకోండి.','Print queue completed. Collect your prints.'],
  reviewRequired:['ప్రింటర్ సమస్య. దయచేసి షాప్‌ను సంప్రదించండి. మళ్లీ చెల్లించవద్దు.','Printer needs attention. Contact the shop. Do not pay again.'],
  paymentExpired:['పేమెంట్ సమయం ముగిసింది. ఇప్పటికే చెల్లిస్తే షాప్‌ను సంప్రదించండి.','Checkout expired. If already paid, contact the shop.'],
  paymentProblem:['పేమెంట్ ఆర్డర్ సమస్య. షాప్‌ను సంప్రదించండి.','Payment order needs attention. Contact the shop.'],
  sheets:['పూర్తి అయిన షీట్లు:','Sheets completed:'], sheetCount:['షీట్లు','sheets'], nextCustomer:['తదుపరి కస్టమర్','Next customer'], newOrder:['కొత్త ఆర్డర్','New order'],
  refreshStatus:['తాజా స్థితి','Refresh status'], uploadError:['ఫైల్ అప్‌లోడ్ విఫలమైంది. మళ్లీ ప్రయత్నించండి.','File upload failed. Try again.'],
  fileLimit:['1–10 ఫైళ్లు; ఒక్కో ఫైల్ 50 MB వరకు.','Choose 1–10 files, 50 MB per file.'], uploading:['అప్‌లోడ్ అవుతోంది','Uploading'], converting:['ఫైల్ ప్రాసెస్ అవుతోంది','Processing file'], converted:['ఫైళ్లు సరిచూశాము. ప్రింట్ సెట్టింగులు ఎంచుకోండి.','Files verified. Choose print options.'],
  checkoutUnavailable:['పేమెంట్ సేవ అందుబాటులో లేదు.','Payment checkout is unavailable.'],
  agentTitle:['ప్రింటర్ ఏజెంట్','Printer agent'], pair:['ఏజెంట్ కనెక్షన్ ఫైల్','Download pairing config'], checkAgent:['ప్రింటర్ స్థితి','Check printer status'], releaseAgent:['ప్రింటర్ సమస్య పరిష్కరించబడింది','Acknowledge printer review'],
  
  title: ['షాప్ డ్యాష్‌బోర్డ్', 'Shop dashboard'], signTitle: ['మీ ఖాతాలోకి ప్రవేశించండి', 'Sign in to your account'],
  signHint: ['షాప్‌కు కేటాయించిన Google ఖాతాను ఉపయోగించండి.', 'Use the Google account assigned to your shop.'],
  login: ['Google ద్వారా లాగిన్', 'Sign in with Google'], logout: ['లాగ్ అవుట్', 'Sign out'],
  shops: ['షాప్ ఖాతాలు', 'Shop accounts'], new: ['కొత్త షాప్', 'New shop'], more: ['మరిన్ని షాపులు', 'Load more shops'],
  name: ['షాప్ పేరు', 'Shop name'], owner: ['యజమాని Google ఇమెయిల్', 'Owner’s Google email'],
  phone: ['దేశం కోడ్‌తో WhatsApp నంబర్', 'WhatsApp number with country code'],
  bw: ['A4 బ్లాక్ & వైట్ · ₹ / పేజీ', 'A4 black & white · ₹ / page'],
  colour: ['A4 కలర్ · ₹ / పేజీ (ఐచ్ఛికం)', 'A4 colour · ₹ / page (optional)'],
  create: ['ఖాతా మరియు QRలు సృష్టించండి', 'Create account and QR codes'], cancel: ['రద్దు', 'Cancel'],
  print: ['QR షీట్ ప్రింట్ / PDF', 'Print QR sheet / PDF'], settings: ['షాప్ సెట్టింగులు', 'Shop settings'],
  save: ['సేవ్ చేయండి', 'Save settings'], shopActive: ['షాప్ ఖాతా యాక్టివ్', 'Shop account enabled'],
  kioskActive: ['కియోస్క్ యాక్టివ్', 'Kiosk enabled'], active: ['యాక్టివ్', 'Enabled'], paused: ['పాజ్‌లో ఉంది', 'Paused'],
  web: ['వెబ్ ద్వారా ప్రింట్', 'Web printing'], whatsapp: ['WhatsApp ద్వారా ప్రింట్', 'WhatsApp printing'],
  open: ['లింక్ తెరవండి', 'Open link'], download: ['PNG డౌన్‌లోడ్', 'Download PNG'],
  saved: ['సెట్టింగులు సేవ్ అయ్యాయి.', 'Settings saved.'], empty: ['ఈ ఖాతాకు ఇంకా షాప్ కేటాయించలేదు.', 'No shops assigned to this account yet.'],
  created: ['షాప్ ఖాతా మరియు రెండు QR కోడ్‌లు సిద్ధం.', 'Shop account and both QR codes are ready.'],
  loading: ['వివరాలు తెస్తున్నాము…', 'Loading…'], kiosk: ['ప్రింట్ కియోస్క్', 'Print kiosk'],
  pending: ['ఈ వెర్షన్‌లో కియోస్క్ వివరాలు చూడవచ్చు. ఫైల్ అప్‌లోడ్ ఇంకా అందుబాటులో లేదు.', 'Kiosk details are available. File upload is not enabled in this version.'],
  unavailable: ['ఈ కియోస్క్ ప్రస్తుతం అందుబాటులో లేదు.', 'This kiosk is currently unavailable.'],
  paper: ['పేపర్ పరిమాణం', 'Paper size'], limit: ['ఒక ఫైల్‌కు గరిష్ఠ పేజీలు', 'Maximum pages per file'],
  noColour: ['అందుబాటులో లేదు', 'Unavailable'], reauthenticate: ['దయచేసి మళ్లీ లాగిన్ చేయండి.', 'Please sign in again.']
};
let language = localStorage.getItem('atm-language') === 'en' ? 'en' : 'te';
export const byId = id => document.getElementById(id);
export const t = key => labels[key][language === 'te' ? 0 : 1];
export function translate(onChange = () => {}) {
  const apply = () => {
    document.documentElement.lang = language;
    document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
    byId('lang').textContent = language === 'te' ? 'English' : 'తెలుగు';
    onChange();
  };
  byId('lang').onclick = () => {
    language = language === 'te' ? 'en' : 'te';
    localStorage.setItem('atm-language', language);
    apply();
  };
  apply();
}
export function status(text, error = false) {
  byId('notice').textContent = text;
  byId('notice').classList.toggle('error', error);
}
export async function api(op, { params, body, user } = {}) {
  const url = new URL('/api/atm', location.origin);
  url.search = new URLSearchParams({ op, ...params });
  const headers = {};
  if (user) headers.Authorization = 'Bearer ' + await user.getIdToken();
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined, cache:'no-store' });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}
export function node(tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  return el;
}

export async function jobsApi(op, body, user) {
  const url=new URL('/api/jobs',location.origin);url.searchParams.set('op',op);
  const headers={'Content-Type':'application/json'};
  if(user)headers.Authorization='Bearer '+await user.getIdToken();
  const response=await fetch(url,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store'});
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error(data.error),{status:response.status});
  return data;
}
