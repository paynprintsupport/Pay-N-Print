import {previewUpdate,visibleWatch,localTime} from '/demo/order-updates.mjs';
import {unpackJob} from '/demo/portable.mjs';

import qrcode from '/demo/qrcode.mjs';
import {save,ordersCSV} from './report.js';
import {shopQuote} from '/demo/pricing.mjs';
const messages = {
  makeUpdate:['WhatsApp preview','WhatsApp ప్రివ్యూ'],
  watchOn:['Auto-refresh on','ఆటో రిఫ్రెష్ ఆన్'],watchOff:['Auto-refresh off','ఆటో రిఫ్రెష్ ఆఫ్'],
  watchHelp:['Check for orders every 30 seconds while this tab is visible.','ఈ ట్యాబ్ కనిపిస్తున్నప్పుడు ప్రతి 30 సెకన్లకు ఆర్డర్లు చూడవచ్చు.'],
  watchWait:['Checking orders…','ఆర్డర్లు చూస్తున్నాం…'],
  watchKey:['Close the station key panel to resume updates.','అప్‌డేట్ల కోసం స్టేషన్ కీ విభాగం మూసివేయండి.'],
  watchHold:['Paused while editing. Save or refresh to resume.','మార్పులు చేస్తున్నప్పుడు ఆగుతుంది. సేవ్ లేదా రిఫ్రెష్ చేయండి.'],
  watchFailed:['Unable to refresh. Showing the last queue. Retrying shortly.','ప్రస్తుత స్థితి అందలేదు. పాత క్యూ కనిపిస్తోంది. మళ్లీ తనిఖీ చేస్తాం.'],
  watchNew:['New orders','కొత్త ఆర్డర్లు'],watchTime:['Checked','తనిఖీ సమయం'],
  staleUpdate:['Order changed. Refresh the queue before sharing the status.','ఆర్డర్ మారింది. మెసేజ్ పంపే ముందు క్యూ రిఫ్రెష్ చేయండి.'],
  colorRate:['A4 colour per side ₹ (optional)','A4 కలర్ ఒక్కో వైపు ₹ (ఐచ్ఛికం)'],
  modeLabel:['Print mode','ప్రింట్ రకం'],color:['Colour','కలర్'],mono:['Black & white','నలుపు తెలుపు'],
  noInk:['Enter a colour rate in shop settings before adding a colour pass.','కలర్ పాస్ చేర్చడానికి ముందు షాపు సెట్టింగుల్లో కలర్ ధర ఇవ్వండి.'],
  inkReady:['Colour ready','కలర్ సిద్ధం'],inkIdle:['Colour unavailable for QR orders','QR ఆర్డర్లకు కలర్ అందుబాటులో లేదు'],
  inkInfo:['Leave blank to disable colour. QR colour orders require a ready colour printer connected via Station 2.5. Both sides are billed separately. Duplex sheet rates apply only to black and white.','కలర్ అవసరం లేకపోతే ఖాళీగా ఉంచండి. QR కలర్ ఆర్డర్ల కోసం స్టేషన్ 2.5తో కలర్ ప్రింటర్ కనెక్ట్ చేసి సిద్ధంగా ఉంచండి. కలర్‌లో ప్రతి వైపుకు విడిగా ధర. డూప్లెక్స్ షీట్ ధర నలుపు తెలుపుకే.'],
  paymentTitle:['Payment before printing','ప్రింట్‌కు ముందు చెల్లింపు'],
  paymentInfo:['Applies only to new QR orders. Payment first requires an encrypted .pnp up to 2 MB and an active payment key under Connect Windows Station. Confirm cash or UPI received at the counter. Station 2.6 checks the receipt and updates Ready after sheet confirmation and Collected after PIN verification. If interrupted, inspect the printer and queue before closing the order. Manual files are separate.','కొత్త QR ఆర్డర్లకే ఈ నియమం. ముందుగా చెల్లింపు ఎంచుకుంటే 2 MB లోపు ఎన్‌క్రిప్ట్ చేసిన .pnp, Windows స్టేషన్‌లో చెల్లింపు కీ అవసరం. నగదు లేదా UPI అందాకే నమోదు చేయండి. స్టేషన్ 2.6 రసీదు తనిఖీ చేస్తుంది. షీట్లు నిర్ధారించాక సిద్ధమని, పిన్ సరిపోయాక తీసుకున్నట్లు నమోదు చేస్తుంది. మధ్యలో ఆగితే ప్రింటర్, క్యూ పరిశీలించండి. మాన్యువల్ ఫైళ్లకు ఈ నియమం వర్తించదు.'],
  newQR:['New QR orders','కొత్త QR ఆర్డర్లు'],standard:['Standard','సాధారణం'],first:['Payment first','ముందుగా చెల్లింపు'],applyRule:['Save rule','నియమం సేవ్ చేయండి'],
  pairRelease:['Create payment key · 2.5+','చెల్లింపు కీ తయారు చేయండి · 2.5+'],
  releaseWarn:['Replace the current key? This station can open encrypted orders and request one print authorization per paid order.','ఇప్పటి కీని మార్చాలా? ఈ స్టేషన్ ఎన్‌క్రిప్ట్ చేసిన ఆర్డర్లు తెరిచి, చెల్లించిన ఆర్డర్‌కు ఒకసారి ప్రింట్ అనుమతి పొందగలదు.'],
  releaseOff:['No active payment key. Payment-first orders are paused until you create one.','చెల్లింపు కీ లేదు. కొత్త కీ తయారు చేసే వరకు ముందుగా చెల్లించే QR ఆర్డర్లు ఆగుతాయి.'],
  releaseOn:['Payment key valid until','చెల్లింపు కీ గడువు'],held:['Print on hold. Refresh and check the receipt, file expiry and station.','ప్రింట్ నిలిపాం. రిఫ్రెష్ చేసి రసీదు, ఫైల్ గడువు, స్టేషన్ తనిఖీ చేయండి.'],
  stationOnly:['Payment recorded · use Station 2.5+','చెల్లింపు నమోదైంది · స్టేషన్ 2.5+ వాడండి'],
  expiredFile:['File expired · review at counter','ఫైల్ గడువు ముగిసింది · కౌంటర్‌లో తనిఖీ చేయండి'],
  stationReview:['Station flagged a problem. Check the printer and paper before proceeding.','స్టేషన్ సమస్యను గుర్తించింది. ముందుగా ప్రింటర్, పేపర్లు పరిశీలించండి.'],
  stationReady:['Station · sheets checked','స్టేషన్ · షీట్లు తనిఖీ చేశారు'],
  stationCollected:['Station · pickup PIN verified','స్టేషన్ · పికప్ పిన్ సరిపోయింది'],
  authorized:['Print authorized','ప్రింట్ అనుమతి ఇచ్చారు'],
  claimed:['Print authorized · check paper','అనుమతి ఇచ్చాం · ప్రింట్ పరిశీలించండి'],
  testTitle:['Razorpay · test mode only','Razorpay · టెస్ట్ మాత్రమే'],
  testInfo:['Owner test only. Use test details. The ₹10 test link expires in 30 minutes. It cannot pay an order, change sales or release a print.','యజమాని పరీక్షకు మాత్రమే. టెస్ట్ వివరాలే వాడండి. ₹10 టెస్ట్ లింక్ గడువు 30 నిమిషాలు. ఆర్డర్ల చెల్లింపులు, వసూళ్లు, ప్రింటింగ్‌పై ప్రభావం ఉండదు.'],
  testState:['Check setup','సెటప్ చూడండి'],testStart:['Create ₹10 test link','₹10 టెస్ట్ లింక్ సృష్టించండి'],testLink:['Open test link ↗','టెస్ట్ లింక్ తెరవండి ↗'],testCheck:['Verify test','టెస్ట్ ధృవీకరించండి'],
  test_disabled:['Test keys are not configured on the server for this shop.','ఈ షాపు టెస్ట్ కీలు సర్వర్‌లో లేవు.'],
  test_idle:['Ready for a test.','పరీక్షకు సిద్ధం.'],test_starting:['Creating link. Check setup again.','లింక్ తయారవుతోంది. మళ్లీ సెటప్ చూడండి.'],
  test_pending:['Waiting for test payment.','టెస్ట్ చెల్లింపు కోసం వేచి ఉంది.'],test_verified:['Test capture verified. No shop receipt created.','టెస్ట్ చెల్లింపు ధృవీకరించాం. షాపు రసీదు నమోదు కాలేదు.'],
  test_review:['Test unconfirmed. Review in Razorpay test mode.','టెస్ట్ ధృవీకరణ కాలేదు. Razorpay టెస్ట్ మోడ్‌లో చూడండి.'],
  testError:['Unable to confirm test status. Check setup again.','టెస్ట్ స్థితి తెలియలేదు. మళ్లీ సెటప్ చూడండి.'],
  loginID:['Shop ID or staff login ID','షాపు ఐడీ లేదా సిబ్బంది లాగిన్ ఐడీ'],
  team:['Team & staff access','సిబ్బంది లాగిన్లు'],
  staffName:['Staff name','సిబ్బంది పేరు'],addStaff:['Create staff login','సిబ్బంది లాగిన్ ఇవ్వండి'],
  staffHint:['Share their assigned login ID and password privately. Staff can see active jobs, open files and record receipts. Only the shop owner can change settings, manage staff, refund or view history and reports.','వారి లాగిన్ ఐడీ, పాస్‌వర్డ్ వ్యక్తిగతంగా ఇవ్వండి. సిబ్బంది ప్రస్తుత ఆర్డర్లు, ఫైళ్లు చూడవచ్చు, వసూళ్లు నమోదు చేయవచ్చు. సెట్టింగులు, సిబ్బంది నిర్వహణ, రిఫండ్, చరిత్ర, రిపోర్టులు యజమానికి మాత్రమే.'],
  remove:['Remove access','అనుమతి తీసేయండి'],revoke:['Remove this login and sign them out?','ఈ లాగిన్ రద్దు చేసి లాగౌట్ చేయాలా?'],
  takenName:['This staff name is already in use.','ఈ పేరు ఇప్పటికే వాడుతున్నారు.'],restricted:['Owner access required.','యజమానికి మాత్రమే అనుమతి ఉంది.'],
  reports:['Sales & order reports','వసూళ్లు, ఆర్డర్ రిపోర్టులు'],period:['Days including today','ఈ రోజుతో కలిపి రోజులు'],today:['Today','ఈ రోజు'],
  periodHelp:['Orders created in the selected period, by IST date. Based on up to 500 retained jobs. Fully refunded receipts are excluded from collections.','ఈ కాలంలో నమోదైన గరిష్ఠంగా 500 భద్రపరచిన ఆర్డర్లు. సమయం IST. రిఫండ్ చేసినవి వసూళ్లలో చేర్చలేదు.'],
  odd:['Last unpaired page','చివర మిగిలిన ఒక పేజీ'],oddSide:['Single-side price','ఒక వైపు ధర'],oddSheet:['Duplex sheet price','రెండు వైపుల షీట్ ధర'],
  maxCopies:['Max copies per online order · 1–3','ఆన్‌లైన్ గరిష్ఠ కాపీలు · 1–3'],
  maxSides:['Max printed sides incl. copies · 1–10','కాపీలతో కలిపి గరిష్ఠ ప్రింట్ వైపులు · 1–10'],
  received:['Total received','మొత్తం వసూళ్లు'],operator:['Recorded by','నమోదు చేసినవారు'],

  tagline:['Tagline for customers','షాపు పరిచయం'],theme:['Shop colour','షాపు పేజీ రంగు'],
  blue:['Blue','నీలం'],teal:['Teal','ఆకుపచ్చ'],plum:['Plum','ఊదా'],rust:['Rust','ఎరుపు'],
  duplexRate:['Duplex per sheet ₹ (optional)','రెండు వైపులైతే షీట్ ధర ₹ (ఐచ్ఛికం)'],
  availability:['Online orders','ఆన్‌లైన్ ఆర్డర్లు'],open:['Accept orders','ఆర్డర్లు తీసుకోండి'],
  auto:['Only when printer is ready','ప్రింటర్ సిద్ధంగా ఉన్నప్పుడే'],stop:['Pause new orders','కొత్త ఆర్డర్లు ఆపండి'],
  rules:['Blank duplex price uses per-side billing. If you enter a sheet price, choose how to bill the last odd page of each copy. Printer-ready mode needs a signal every 150 seconds.','షీట్ ధర ఖాళీగా ఉంచితే ఒక్కో వైపు ధర వర్తిస్తుంది. షీట్ ధర ఇస్తే చివరి బేసి పేజీ ధరను విడిగా ఎంచుకోండి. ప్రింటర్ మోడ్‌లో 150 సెకన్లలోపు ఏజెంట్ నుంచి సమాచారం రావాలి.'],
  signal:['Printer agent','ప్రింటర్ ఏజెంట్'],manualMode:['Manual','మాన్యువల్'],
  disconnected:['Disconnected','కనెక్షన్ లేదు'],busy:['Printer busy','ప్రింటర్ బిజీ'],attention:['Check printer','ప్రింటర్ చూడండి'],
  offline:['Offline','ఆఫ్‌లైన్'],stale:['Signal lost','సిగ్నల్ లేదు'],stopped:['Stopped','ఆగింది'],
  pairAgent:['Create agent key','ఏజెంట్ కీ తయారు చేయండి'],rekey:['Replace the previous key? The existing station will disconnect.','పాత కీ రద్దు చేసి కొత్తది ఇవ్వాలా? ఇప్పటికే ఉన్న స్టేషన్ డిస్‌కనెక్ట్ అవుతుంది.'],

  admin:['Admin','అడ్మిన్'],csv:['Orders CSV ↓','ఆర్డర్లు CSV ↓'],
  publish:['Shop link, QR and pricing','షాపు లింక్, QR, ధరలు'],
  publicNote:['Publishing makes your name and price public and lets customers send sample orders. Choose a permanent link with 3–32 lowercase letters, digits or hyphens. Start with a letter.','లింక్ ఇచ్చాక మీ షాపు పేరు, ధర అందరికీ కనిపిస్తాయి. నమూనా ఆర్డర్లు అందుతాయి. చిన్న ఆంగ్ల అక్షరంతో మొదలయ్యే 3–32 అక్షరాలు, అంకెలు లేదా హైఫన్ వాడండి. లింక్ శాశ్వతం.'],
  slug:['Link after /','లింక్‌లో / తరువాత'],rate:['A4 B&W per side ₹','A4 నలుపు తెలుపు ఒక్కో వైపు ₹'],
  publishSave:['Publish link & price','లింక్, ధర ప్రచురించండి'],qrSave:['Download shop QR ↓','షాపు QR డౌన్‌లోడ్ ↓'],
  paused:['This shop is paused or the plan has expired. Contact the owner.','షాపు పాజ్ అయింది లేదా గడువు ముగిసింది. అడ్మిన్‌ను సంప్రదించండి.'],
  taken:['Link already used. Choose a different one.','ఈ లింక్ వాడుకలో ఉంది. మరొకటి ఎంచుకోండి.'],
  cash:['Cash','నగదు'],upi:['UPI','UPI'],unpaid:['Unpaid','చెల్లించలేదు'],refunded:['Refunded','తిరిగి ఇచ్చారు'],
  refund:['Record refund','రిఫండ్ నమోదు'],recordPaid:['Record a payment already received?','ఇప్పటికే అందిన చెల్లింపు నమోదు చేయాలా?'],
  recordRefund:['Confirm you already returned the full amount.','మొత్తం ఇప్పటికే తిరిగి ఇచ్చారా?'],
  online:['Online','ఆన్‌లైన్'],download:['Save .pnp ↓','.pnp డౌన్‌లోడ్ ↓'],
  unknown:['This file is unavailable. Ask the customer for their .pnp.','ఫైల్ అందుబాటులో లేదు. కస్టమర్ నుంచి .pnp తీసుకోండి.'],
  connect:['Connect Windows Station','Windows స్టేషన్ కనెక్ట్ చేయండి'],
  pairHint:['Agent key allows the Windows operator to report printer readiness, view the queue and open encrypted waiting files with the customer’s separate code. A view-only key lists orders. Either key lasts 8 hours and replaces the previous key. Keep it private.','ఏజెంట్ కీతో Windows ఆపరేటర్ ప్రింటర్ స్థితి పంపవచ్చు, క్యూ చూడవచ్చు, కస్టమర్ ఇచ్చే కోడ్‌తో వేచి ఉన్న ఫైల్ తెరవవచ్చు. వీక్షణ కీతో క్యూ మాత్రమే చూడవచ్చు. కొత్త కీ ఇస్తే పాతది రద్దవుతుంది. కీ 8 గంటలు పనిచేస్తుంది. రహస్యంగా ఉంచండి.'],
  pair:['View-only key','వీక్షణ కీ'],unpair:['Revoke key','కీ రద్దు'],copyKey:['Copy private key','కీ కాపీ'],

  byFile:['Files','ఫైళ్లు'],count:['Count pages','పేజీలు లెక్కించండి'],
  formats:['PDF, photos, Word, Excel, PowerPoint, TXT or CSV. Up to 10 files, 10 MB total. Pages are counted on this device.','PDF, ఫొటోలు, Word, Excel, PowerPoint, TXT లేదా CSV. 10 ఫైళ్లు, మొత్తం 10 MB వరకు. మీ పరికరంలోనే పేజీలు లెక్కిస్తాం.'],
  preview:['Preview and print ↗','ప్రివ్యూ చూసి ప్రింట్ చేయండి ↗'],
  previewHint:['A new tab opens for manual printing. Up to 3 copies and 10 printed sides at a time. Save the order separately below. Only the order details are stored.','ప్రింట్ కోసం కొత్త ట్యాబ్ తెరుచుకుంటుంది. ఒకేసారి 3 కాపీలు, మొత్తం 10 ప్రింట్ వైపుల వరకు. ఆర్డర్‌ను కింద విడిగా నమోదు చేయండి. ఆర్డర్ వివరాలు మాత్రమే సేవ్ అవుతాయి.'],
  docsError:['Check file sizes and formats, or save as PDF in the original app.','ఫైల్ పరిమాణం, రకం చూడండి లేదా అసలు యాప్‌లో PDFగా సేవ్ చేయండి.'],
  tabError:['Allow a new tab or use the print tool directly.','కొత్త ట్యాబ్‌కు అనుమతించండి లేదా ప్రింట్ టూల్ నేరుగా తెరవండి.'],
  tool:['Print tool ↗','ప్రింట్ టూల్ ↗'], pilot:['Shop dashboard · Pilot','షాపు డ్యాష్‌బోర్డ్ · ప్రయోగ దశ'],
  headline:['Your print queue, in one place.','మీ షాపు ఆర్డర్లన్నీ ఒకే చోట.'],
  intro:['Register each shop separately. Sign in from a phone or computer to track jobs through pickup.','ప్రతి షాపుకు విడిగా రిజిస్టర్ చేయండి. ఫోన్ లేదా కంప్యూటర్‌లో లాగిన్ అయి ఆర్డర్ నుంచి పికప్ వరకు నమోదు చేయండి.'],
  login:['Sign in','లాగిన్'],register:['Register shop','షాపు నమోదు'], welcome:['Shop login','షాపు లాగిన్'],start:['Create a shop account','కొత్త షాపు ఖాతా'],
  name:['Shop name','షాపు పేరు'],id:['Shop ID','షాపు ఐడీ'],password:['Password · 10+ characters','పాస్‌వర్డ్ · కనీసం 10 అక్షరాలు'],
  repeat:['Confirm password','పాస్‌వర్డ్ మళ్లీ ఇవ్వండి'],terms:['I agree to store my shop account and order details online. I will use sample jobs without customer information.','షాపు ఖాతా, ఆర్డర్ వివరాలు ఆన్‌లైన్‌లో భద్రపరచడానికి అంగీకరిస్తున్నాను. కస్టమర్ వివరాలు లేని నమూనాలే వాడతాను.'],
  save:['Save your assigned Shop ID and password securely. Account recovery is not available in this pilot.','షాపు ఐడీ, పాస్‌వర్డ్ జాగ్రత్తగా దాచుకోండి. ఈ దశలో మర్చిపోతే తిరిగి పొందే సదుపాయం లేదు.'],
  out:['Sign out','లాగౌట్'],copy:['Copy ID','ఐడీ కాపీ'],copied:['Copied','కాపీ అయింది'],refresh:['Refresh','రిఫ్రెష్'],
  new:['+ Add order','+ కొత్త ఆర్డర్'],byHand:['Manual','వివరాలు'],byPass:['Pickup pass','పికప్ పాస్'],
  privacy:['Select the .pnp from Create pickup pass. Only the reference and print settings go to your shop account. The file and long code stay on this device.','పికప్ పాస్‌తో వచ్చిన .pnp ఫైల్ ఎంచుకోండి. నంబర్, ప్రింట్ సెట్టింగులు మాత్రమే ఖాతాకు వెళ్తాయి. ఫైల్, పొడవైన కోడ్ ఈ పరికరంలోనే ఉంటాయి.'],
  pick:['Pickup file (.pnp)','పికప్ ఫైల్ (.pnp)'],key:['Long opening code (not the pickup PIN)','ఫైల్ తెరిచే పొడవైన కోడ్ (పికప్ పిన్ కాదు)'],
  check:['Review details','వివరాలు చూడండి'],record:['Add to waiting list','క్యూలో చేర్చండి'],sides:['A4 · Print sides','A4 · ముద్రించే వైపులు'],
  single:['One side','ఒక వైపు'],double:['Both sides','రెండు వైపులు'],pages:['Pages','పేజీలు'],copies:['Copies','కాపీలు'],sheets:['Sheets','షీట్లు'],
  orders:['Print orders','ప్రింట్ ఆర్డర్లు'],active:['Active','ప్రస్తుత ఆర్డర్లు'],closed:['History','చరిత్ర'],
  waiting:['Waiting','వేచి ఉన్నాయి'],printing:['Printing','ప్రింట్ అవుతున్నాయి'],ready:['Ready','సిద్ధం'],collected:['Collected','తీసుకున్నారు'],cancelled:['Cancelled','రద్దయింది'],
  printingAction:['Mark printing','ప్రింట్ మొదలైంది'],readyAction:['Mark ready','సిద్ధమైంది'],collectedAction:['Mark collected','తీసుకున్నారు'],cancelledAction:['Cancel','రద్దు'],
  confirm:['Cancel this order?','ఈ ఆర్డర్ రద్దు చేయాలా?'],estimate:['Estimate','అంచనా'],
  empty:['Your queue is clear. Add an order or import a pickup pass.','క్యూలో ఆర్డర్లు లేవు. కొత్త ఆర్డర్ లేదా పికప్ పాస్ చేర్చండి.'],
  archived:['Collected and cancelled orders will appear here.','తీసుకున్న, రద్దయిన ఆర్డర్లు ఇక్కడ కనిపిస్తాయి.'],
  retain:['Up to 500 orders per shop. Older closed entries rotate out first. Times shown in IST.','షాపుకు 500 ఆర్డర్ల వరకు ఉంచుతాం. పాత ముగిసిన ఆర్డర్లు ముందుగా తొలగుతాయి. సమయం IST.'],
  manual:['Record only verified payments and refunds. For payment-first orders, refresh after printing and check the paper before marking ready.','నిర్ధారించిన చెల్లింపులు, రిఫండ్లు మాత్రమే నమోదు చేయండి. ప్రింట్ అయ్యాక రిఫ్రెష్ చేసి పేపర్ చూసి సిద్ధమైందని నమోదు చేయండి.'],
  mismatch:['Passwords do not match.','పాస్‌వర్డ్‌లు సరిపోలలేదు.'],badLogin:['Check your Shop ID and password.','షాపు ఐడీ, పాస్‌వర్డ్ సరిచూడండి.'],
  expired:['Please sign in again.','మళ్లీ లాగిన్ అవ్వండి.'],changed:['The queue or account changed. Refresh before trying again.','క్యూ లేదా ఖాతా మారింది. రిఫ్రెష్ చేసి మళ్లీ ప్రయత్నించండి.'],
  details:['Check the details. Use up to 20,000 printed sides per order.','వివరాలు సరిచూడండి. ఒక్కో ఆర్డర్‌కు గరిష్ఠంగా 20,000 ముద్రిత వైపులు.'],
  duplicate:['This pass is already in the queue or history.','ఈ పాస్ క్యూ లేదా చరిత్రలో ఇప్పటికే ఉంది.'],
  full:['Close an existing order to make room.','ముందుగా ఒక ఆర్డర్ పూర్తి చేయండి.'],
  wait:['Too many attempts. Try again in a minute.','ఒక నిమిషం ఆగి మళ్లీ ప్రయత్నించండి.'],
  invalid:['Check the pickup file and long opening code. Older preview files cannot be imported.','పికప్ పాస్ ఫైల్, పొడవైన కోడ్ సరిచూడండి. పాత ప్రివ్యూ ఫైళ్లు పనిచేయవు.'],
  unavailable:['Could not reach the shop service. Reload and check the queue before retrying.','షాపు సర్వీస్ అందుబాటులో లేదు. మళ్లీ ప్రయత్నించే ముందు పేజీ రీలోడ్ చేసి క్యూ చూడండి.'],
};
const $=id=>document.getElementById(id);
let lang=new URLSearchParams(location.search).get('lang');
if(!['te','en'].includes(lang)){
  try{lang=JSON.parse(localStorage.getItem('pnp.language'));}catch{}
}
let en=lang==='en',creating=false,historyView=false,shop=null,busy=false,loading=true;
const t=k=>(messages[k]||messages.unavailable)[en?0:1];
const write=(id,value)=>{$(id).textContent=value;};
const press=(id,value)=>$(id).setAttribute('aria-pressed',String(value));
const money=paise=>'₹'+(paise/100).toLocaleString('en-IN');
const stamp=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});
function node(tag,value,css=''){
  const e=document.createElement(tag);
  e.className=css;
  if(value!==undefined)e.textContent=value;
  return e;
}
function notify(msg){
  for(const id of ['notice','problem'])$(id).hidden=true;
  if(msg){
    const id=$('sheet').open?'problem':'notice';
    write(id,t(msg));
    $(id).hidden=false;
    $(id).scrollIntoView({block:'nearest'});
  }
}
function mode(create){
  creating=create;
  press('login',!creating);press('register',creating);
  $('nameField').hidden=$('consent').hidden=!creating;
  $('idField').hidden=$('shopID').disabled=creating;
  $('agree').disabled=$('repeat').disabled=$('shopName').disabled=!creating;
  $('password').autocomplete=creating?'new-password':'current-password';
  write('entryTitle',t(creating?'start':'welcome'));
  write('submit',t(creating?'register':'login'));
}
let diagnostic=null;
function testView(){
  const state=diagnostic?.state;
  $('testStart').hidden=state!=='idle';
  $('testCheck').hidden=!['pending','verified','review'].includes(state);
  const link=$('testLink');
  link.hidden=true;link.removeAttribute('href');
  if(state==='pending'&&diagnostic.url){link.href=diagnostic.url;link.hidden=false;}
  write('testResult',state?t('test_'+state):'');
}
let watching=false,watchError=false,checked=0,added=0,watchEpoch=0,editing=false;
function updateHealth(){
  $('shopHealth').hidden=!shop||!!shop.member;
  if(!shop||shop.member)return;
  const pick=(a,b)=>en?a:b;
  const reason=!shop.slug?pick('Publish a shop link to start.','ముందుగా షాపు లింక్ ప్రచురించండి.'):
    shop.accepting===false?pick('New online orders are paused.','కొత్త ఆన్‌లైన్ ఆర్డర్లు నిలిపివేశారు.'):
    shop.strict&&!(shop.releaseUntil>Date.now())?pick('Pair a station with print release enabled.','ప్రింట్ అనుమతితో స్టేషన్ కనెక్ట్ చేయండి.'):
    shop.requireAgent&&shop.agent?.state!=='ready'?pick('Waiting for a ready printer.','ప్రింటర్ సిద్ధం కావాలి.'):'';
  $('shopHealth').dataset.open=String(!reason);
  write('portalHealth',reason?pick('Shop QR · Paused','షాపు QR · పాజ్'):pick('Shop QR · Accepting orders','షాపు QR · ఆర్డర్లు తీసుకుంటున్నాం'));
  write('healthReason',reason||pick('Max copies ','గరిష్ఠ కాపీలు ')+shop.maxCopies+' · '+pick('Max sides ','గరిష్ఠ వైపులు ')+shop.maxSides);
  const day=n=>new Date(n+19800000).toISOString().slice(0,10);
  const today=day(Date.now());
  const n=shop.jobs.filter(j=>day(j.created)===today).length;
  const pending=shop.jobs.filter(j=>['waiting','printing','ready'].includes(j.status)&&j.receipt==='unpaid').length;
  const review=shop.jobs.filter(j=>j.station?.reviewAt&&j.status==='printing').length;
  write('todayTotal',pick('Orders today · IST','ఈరోజు ఆర్డర్లు · IST')+'  '+n);
  write('needsCheck',pick('Open unpaid ','చెల్లించాల్సినవి ')+pending+' · '+pick('Check prints ','ప్రింట్ తనిఖీ ')+review);
}
function paintAgent(orderMode){
  updateHealth();
  write('agentInfo',t('availability')+' · '+t(orderMode)+'   /   '+t('signal')+' · '+
    (shop.agent?t(shop.agent.state)+(shop.agent.seen?' · '+stamp.format(shop.agent.seen)+' IST':''):t('refresh')));
  if(shop.colorRate)$('agentInfo').textContent+=' · '+t(shop.agent?.color?'inkReady':'inkIdle')+' · '+money(shop.colorRate);
}
function watchLabel(){
  write('watchQueue',t(watching?'watchOn':'watchOff'));
  press('watchQueue',watching);
  write('watchStatus',!watching?t('watchHelp'):showingKey()?t('watchKey'):editing?t('watchHold'):watchError?t('watchFailed'):
    !checked?t('watchWait'):(added?t('watchNew')+' '+added+' · ':'')+t('watchTime')+' '+localTime(checked));
}
function render(){
  watchLabel();
  document.documentElement.lang=en?'en':'te';
  $('admin').href='/admin?lang='+(en?'en':'te');
  $('tool').href='/demo?lang='+(en?'en':'te');
  write('lang',en?'తెలుగు':'English');
  document.querySelectorAll('[data-i]').forEach(e=>e.textContent=t(e.dataset.i));
  $('wait').hidden=!loading;
  $('entry').hidden=!!shop||loading;
  $('dashboard').hidden=$('out').hidden=!shop;
  mode(creating);
  $('account').hidden=$('management').hidden=$('closed').hidden=!!shop?.member;
  if(!shop||shop.member){diagnostic=null;updateHealth()}
  testView();
  if(!shop||shop.member){
    $('invite').reset();$('members').replaceChildren();$('totals').replaceChildren();
    $('settings').reset();$('qr').removeAttribute('src');$('qrSave').removeAttribute('href');$('url').removeAttribute('href');write('url','');write('planInfo','');$('link').value='';
  }
  if(!shop){
    for(const id of ['jobs','stats','identity','title'])$(id).replaceChildren();
    return;
  }
  if(shop.member)historyView=false;
  else{
  renderManagement();
  $('strict').value=shop.strict?'yes':'no';
  write('releaseStatus',shop.releaseUntil>Date.now()?t('releaseOn')+' '+stamp.format(shop.releaseUntil)+' IST':shop.strict?t('releaseOff'):'');
  $('maxSides').value=shop.maxSides;$('maxCopies').value=shop.maxCopies;
  $('oddSingle').value=shop.oddSingle?'yes':'no';
  write('planInfo',shop.plan+' · '+(shop.expiry?shop.expiry+' IST · ':'')+money(shop.fee)+'   /   A4 '+money(shop.rate));
  $('slug').value=shop.slug;$('slug').readOnly=!!shop.slug;
  $('rate').value=shop.rate/100;
  $('colorRate').value=shop.colorRate?shop.colorRate/100:'';
  $('duplexRate').value=shop.duplexRate?shop.duplexRate/100:'';
  $('tagline').value=shop.tagline||'';$('theme').value=shop.theme||'blue';
  const orderMode=shop.accepting===false?'stop':shop.requireAgent?'auto':'open';
  $('availability').value=orderMode;
  paintAgent(orderMode);
  $('publicLink').hidden=!shop.slug;
  if(shop.slug){
    const url=location.origin+'/'+shop.slug;
    const qr=qrcode(0,'M');qr.addData(url);qr.make();
    $('url').href=url;write('url',url);
    $('qr').src=$('qrSave').href=qr.createDataURL(10,40);
    $('qrSave').download=shop.slug+'-QR.gif';
  }
  $('copyKey').hidden=$('link').hidden=!shop.link;
  $('link').value=shop.link||'';
  }
  write('identity',shop.id+(shop.member?'-'+shop.member:''));write('title',shop.name);
  const stages=['waiting','printing','ready','collected'];
  $('stats').replaceChildren(...stages.map(stage=>{
    const e=node('div',t(stage));
    e.append(node('b',shop.jobs.filter(x=>x.status===stage).length));
    return e;
  }));
  press('active',!historyView);press('closed',historyView);
  const next={waiting:'printing',printing:'ready',ready:'collected'};
  const rows=shop.jobs.filter(j=>!!next[j.status]!==historyView).map(j=>{
    const row=node('article'),code=node('div'),details=node('div'),buttons=node('div',undefined,'row');
    code.append(node('strong',j.ref),node('span',stamp.format(j.created)));
    details.append(node('b',t('pages')+' '+j.pages+' × '+t('copies')+' '+j.copies),
      node('span',t(j.color?'color':'mono')+' · '+t(j.sides)+' · '+t('sheets')+' '+j.sheets+' · '+t('estimate')+' '+money(j.amount)));
    code.append(node('span',(j.source==='online'?t('online')+' · ':'')+t(j.receipt)));
    const receipt=method=>{
      const b=node('button',t(method==='refunded'?'refund':method));
      b.onclick=()=>{if(confirm(t(method==='refunded'?'recordRefund':'recordPaid')+' '+money(j.amount)))request('receipt',{ref:j.ref,method});};
      return b;
    };
    const expired=j.strict&&j.status==='waiting'&&j.fileUntil<=Date.now();
    if(j.strict&&j.claimedAt){
      const attention=j.status==='printing'&&j.station?.reviewAt;
      details.append(node('span',t(j.status==='printing'&&!attention?'claimed':'authorized')+' · '+stamp.format(j.claimedAt)));
      if(attention)details.append(node('strong',t('stationReview')+' · '+stamp.format(attention),'stationProblem'));
      if(j.station?.readyAt)details.append(node('span',t('stationReady')+' · '+stamp.format(j.station.readyAt),'stationOK'));
      if(j.station?.collectedAt)details.append(node('span',t('stationCollected')+' · '+stamp.format(j.station.collectedAt),'stationOK'));
    }else if(j.strict&&j.status==='waiting')details.append(node('span',t(expired?'expiredFile':['cash','upi'].includes(j.receipt)?'stationOnly':'first')));
    if(!expired&&j.receipt==='unpaid'&&j.status!=='cancelled')buttons.append(receipt('cash'),receipt('upi'));
    if(j.confirmedBy)code.append(node('span',t('operator')+' · '+j.confirmedBy));
    if(!(j.strict&&j.status==='printing')&&!shop.member&&['cash','upi'].includes(j.receipt))buttons.append(receipt('refunded'));
    if(!j.strict&&j.fileUntil>Date.now()&&!historyView){
      const b=node('button',t('download'));
      b.onclick=()=>request('download',{ref:j.ref});buttons.append(b);
    }
    const action=(status,style)=>{
      const b=node('button',t(status+'Action'),style);
      b.dataset.next=status;
      b.onclick=()=>{
        if(status==='cancelled'&&!confirm(t('confirm')))return;
        request('move',{ref:j.ref,next:status});
      };
      return b;
    };
    if(!historyView){
      if(j.status!=='ready'&&!(shop.member&&['cash','upi'].includes(j.receipt)))buttons.append(action('cancelled','link'));
      if(!j.strict||j.status!=='waiting')buttons.append(action(next[j.status],'primary'));
    }
    const share=node('button',t('makeUpdate'),'shareUpdate');
    share.onclick=()=>request('statusPreview',{ref:j.ref,status:j.status,created:j.created,asMember:shop.member||''});
    buttons.append(share);
    row.append(code,details,node('em',t(j.status),j.status),buttons);
    return row;
  });
  $('jobs').replaceChildren(...(rows.length?rows:[node('div',t(historyView?'archived':'empty'),'empty')]));
}
function lock(value){
  busy=value;
  document.querySelectorAll('button').forEach(b=>b.disabled=value);
  document.body.setAttribute('aria-busy',String(value));
}
function clear(){
  ++watchEpoch;watching=editing=watchError=false;checked=added=0;
  queueWatch.cancel();
  $('orderMessage')?.close();
  shop=null;historyView=false;creating=false;
  $('save').hidden=true;
  $('access').reset();$('sheet').close();
}
// The cookie is shared between tabs. Clear the previous dashboard in every
// other open tab on account changes. No identity or credentials go in storage.
let accountEpoch=0;
const sessionSignal='pnp.shop.session-change';
function changedAccount(){
  try{localStorage.setItem(sessionSignal,crypto.randomUUID());}catch{}
}
window.addEventListener('storage',event=>{
  if(event.key!==sessionSignal)return;
  ++accountEpoch;
  clear();
  loading=false;
  render();
  notify('expired');
});
// Background updates never replace an unsaved form, a displayed key or an open dialog.
function showingKey(){return !!(shop?.link&&$('account').querySelector('details[open] input#link'));}
$('link').closest('details').addEventListener('toggle',()=>{
  watchLabel();
  if(watching&&!showingKey())queueWatch.reset(true);
});
function allowWatch(){
  return watching&&shop&&!busy&&!editing&&!document.querySelector('dialog[open]')&&
    !showingKey();
}
const queueWatch=visibleWatch({enabled:()=>!!(watching&&shop),run:refreshQueue});
async function refreshQueue(){
  if(!allowWatch())return true;
  const epoch=watchEpoch,current=shop;
  try{
    const res=await fetch('/api/shops',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json','X-PnP-Shop':'1'},
      body:JSON.stringify({action:'list',watch:true,id:current.id,asMember:current.member||'',revision:current.revision}),
      signal:AbortSignal.timeout(12000)});
    const data=await res.json();
    if(epoch!==watchEpoch||shop!==current||!watching)return true;
    if(!res.ok&&['expired','changed'].includes(data.error)){
      clear();render();notify('expired');return true;
    }
    if(!allowWatch()||document.hidden)return true;
    if(!res.ok)throw Error();
    if(data.same!==true){
      if(!Array.isArray(data.jobs)||data.id!==current.id||data.member!==current.member||data.revision<current.revision)throw Error();
      const known=new Set(current.jobs.map(j=>j.ref));
      added=data.jobs.filter(j=>!known.has(j.ref)&&j.status==='waiting').length;
      shop=data;
    }else{
      added=0;
      if(!current.member&&data.agent){
        current.agent=data.agent;
        paintAgent(current.accepting===false?'stop':current.requireAgent?'auto':'open');
      }
    }
    checked=Date.now();watchError=false;
    if(data.same!==true)render();
    else watchLabel();
    return true;
  }catch{
    if(epoch===watchEpoch&&watching){watchError=true;watchLabel();}
    return false;
  }
}
$('watchQueue').onclick=()=>{
  ++watchEpoch;watching=!watching;watchError=false;added=checked=0;
  watchLabel();queueWatch.reset(true);
};
for(const id of ['settings','invite','strict'])$(id).addEventListener('input',()=>{editing=true;watchLabel();});
async function request(action,fields={}){
  if(busy)return;
  ++watchEpoch;lock(true);notify();
  const initial=loading,epoch=accountEpoch;
  const body={action,...fields};
  if(shop)Object.assign(body,{id:shop.id,revision:shop.revision});
  try{
    const res=await fetch('/api/shops',{method:'POST',cache:'no-store',
      headers:{'Content-Type':'application/json','X-PnP-Shop':'1'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
    const data=await res.json();
    if(epoch!==accountEpoch)return;
    if(!res.ok){
      if(data.error==='expired'||data.error==='changed'){
        if(data.error==='expired'||action==='list')clear();
        else $('sheet').close();
      }
      if(!(initial&&data.error==='expired'))notify(action==='statusPreview'&&data.error==='changed'?'staleUpdate':data.error==='login'?'badLogin':data.error||'unavailable');
      return;
    }
    if(action==='statusPreview'){previewUpdate(data,!en);return;}
    if(action==='logout'){clear();changedAccount();return;}
    if(action.startsWith('test')){diagnostic=data;return;}
    if(action==='download'){
      const file=new Blob([Uint8Array.from(atob(data.file),x=>x.charCodeAt(0))],{type:'application/octet-stream'});
      save(URL.createObjectURL(file),fields.ref+'.pnp');return;
    }
    shop=data;checked=Date.now();added=0;watchError=false;
    if(['list','publish','paymentRule','teamAdd'].includes(action))editing=false;
    if(action==='register'||action==='login'){
      changedAccount();$('access').reset();$('save').hidden=action!=='register';
    }
    if(action==='teamAdd')$('invite').reset();
    if(action==='add'){historyView=false;$('sheet').close();}
  }catch{notify('unavailable');}
  finally{
    loading=false;
    if(action!=='statusPreview'||!shop)render();
    lock(false);
    if(watching)queueWatch.reset();
  }
}
$('lang').onclick=()=>{
  en=!en;
  const value=en?'en':'te';
  try{localStorage.setItem('pnp.language',JSON.stringify(value));}catch{}
  history.replaceState(null,'','?lang='+value);
  notify();render();
};
for(const id of ['login','register'])$(id).onclick=()=>{
  notify();$('access').reset();mode(id==='register');
};
$('access').onsubmit=e=>{
  e.preventDefault();
  const password=$('password').value;
  if(creating&&password!==$('repeat').value)return notify('mismatch');
  if(creating)request('register',{name:$('shopName').value,password,agree:$('agree').checked});
  else request('login',{id:$('shopID').value.trim(),password});
};
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('identity').textContent);write('copy',t('copied'));}
  catch{const r=document.createRange();r.selectNodeContents($('identity'));getSelection().removeAllRanges();getSelection().addRange(r);}
};
$('active').onclick=()=>{historyView=false;render();};
$('closed').onclick=()=>{historyView=true;render();};
$('refresh').onclick=()=>request('list');
$('out').onclick=()=>request('logout');
function quote(){
  const p=Number($('pages').value),c=Number($('copies').value);
  const n=Math.ceil(p/($('sides').value==='double'?2:1))*c;
  write('quote',p*c>20000?t('details'):t('sheets')+' '+n+' · '+t('estimate')+' '+money((Number.isInteger(p)&&p>0&&p<=1000&&Number.isInteger(c)&&c>0&&c<=500)?shopQuote(p,c,$('sides').value,shop,$('ink').value==='color').amount:0));
}
let localFile=null,stopPreview=()=>{};
function clearDocuments(){
  localFile=null;
  stopPreview();
  $('documents').reset();
  $('sendPreview').hidden=true;
}
function choose(importPass,byFile=false){
  clearDocuments();
  press('byFile',byFile);
  $('documents').hidden=!byFile;
  notify();$('job').reset();$('import').reset();
  press('byHand',!importPass&&!byFile);press('byPass',importPass);
  $('import').hidden=!importPass;
  $('job').hidden=importPass||byFile;
  $('inkPicker').hidden=!shop.colorRate;
  for(const id of ['pages','copies','sides','ink'])$(id).disabled=importPass;
  write('ref','');quote();
}
$('add').onclick=()=>{choose(false);$('sheet').showModal();};
$('close').onclick=()=>$('sheet').close();
$('sheet').oncancel=e=>{if(busy)e.preventDefault();};
$('sheet').onclose=()=>{clearDocuments();$('import').reset();$('job').reset();write('ref','');};
$('byFile').onclick=()=>choose(false,true);
$('documents').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  notify();lock(true);
  const epoch=accountEpoch;
  try{
    const {prepareFiles}=await import('/demo/formats.mjs');
    const writer=()=>import('/demo/writer.mjs');
    const file=await prepareFiles([...$('docs').files],name=>'/demo/'+name,writer);
    if(file.size>10485760)throw Error();
    const {PDFDocument}=await writer();
    const doc=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false,throwOnInvalidObject:true});
    const count=doc.getPageCount();
    if(count<1||count>1000)throw Error();
    if(epoch!==accountEpoch||!$('sheet').open)return;
    localFile=file;
    $('pages').value=count;
    $('pages').disabled=true;
    $('documents').reset();
    $('documents').hidden=true;
    $('job').hidden=$('sendPreview').hidden=false;
    quote();
  }catch{notify('docsError');}
  finally{lock(false);}
};
$('previewOrder').onclick=()=>{
  if(!localFile||!$('job').reportValidity())return;
  const copies=Number($('copies').value);
  if(copies>3)return notify('previewHint');
  notify();stopPreview();
  try{
    const name='prepare-'+crypto.randomUUID();
    const channel=new BroadcastChannel(name);
    const job={file:localFile,copies,color:$('ink').value==='color',duplex:$('sides').value==='double'};
    const timer=setTimeout(()=>{stopPreview();notify('tabError');},25000);
    stopPreview=()=>{clearTimeout(timer);channel.close();stopPreview=()=>{};};
    channel.onmessage=e=>{
      if(e.origin!==location.origin||e.data!=='ready')return;
      try{channel.postMessage(job);}catch{notify('tabError');}
      stopPreview();
    };
    window.open($('tool').href+'#'+name,'_blank','noopener');
  }catch{stopPreview();notify('tabError');}
};
window.addEventListener('pagehide',clearDocuments);
$('byPass').onclick=()=>choose(true);
$('byHand').onclick=()=>choose(false);
$('import').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  lock(true);notify();
  try{
    const job=await unpackJob($('pass').files[0],$('code').value);
    job.pixels.fill(0);
    if(!$('sheet').open)return;
    if(!job.verifier||!/^PN-[A-F0-9]{12}$/.test(job.ref))throw Error();
    $('import').reset();$('import').hidden=true;
    $('pages').value=job.pages;$('copies').value=job.copies;
    if(job.color&&!shop.colorRate){choose(true);notify('noInk');return;}
    $('ink').value=job.color?'color':'mono';
    $('sides').value=job.duplex?'double':'single';
    write('ref',job.ref);quote();$('job').hidden=false;
  }catch{notify('invalid');}
  finally{lock(false);}
};
$('job').oninput=quote;
$('job').onsubmit=e=>{
  e.preventDefault();
  request('add',{ref:$('ref').textContent||undefined,pages:Number($('pages').value),
    copies:Number($('copies').value),sides:$('sides').value,color:$('ink').value==='color'});
};
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
function dated(){
  const day=86400000,offset=19800000;
  const midnight=Math.floor((Date.now()+offset)/day)*day-offset;
  const start=midnight-(Number($('period').value)-1)*day;
  return shop.jobs.filter(j=>j.created>=start&&j.created<midnight+day);
}
function renderManagement(){
  $('members').replaceChildren(...shop.team.map(member=>{
    const line=node('div',undefined,'row');
    const remove=node('button',t('remove'));
    remove.onclick=()=>{if(confirm(t('revoke')+' '+member.name))request('teamRemove',{member:member.id});};
    line.append(node('b',member.name),node('code',shop.id+'-'+member.id),remove);
    return line;
  }));
  const jobs=dated();
  const sum=key=>jobs.filter(j=>j.receipt===key).reduce((n,j)=>n+j.amount,0);
  const values=[['orders',jobs.length],['collected',jobs.filter(j=>j.status==='collected').length],
    ['cash',money(sum('cash'))],['upi',money(sum('upi'))],['refunded',money(sum('refunded'))],['received',money(sum('cash')+sum('upi'))]];
  $('totals').replaceChildren(...values.map(([key,value])=>{
    const box=node('div',t(key));box.append(node('b',String(value)));return box;
  }));
}
$('invite').onsubmit=e=>{
  e.preventDefault();
  const password=$('staffPassword').value;$('staffPassword').value='';
  request('teamAdd',{name:$('staffName').value,password});
};
$('period').onchange=()=>renderManagement();
$('reportCSV').onclick=()=>ordersCSV({...shop,jobs:dated()});
$('csv').onclick=()=>ordersCSV(shop);
$('settings').onsubmit=e=>{
  e.preventDefault();
  request('publish',{slug:$('slug').value.trim(),rate:Math.round(Number($('rate').value)*100),
    maxSides:Number($('maxSides').value),maxCopies:Number($('maxCopies').value),oddSingle:$('oddSingle').value==='yes',
    colorRate:Math.round(Number($('colorRate').value)*100),duplexRate:Math.round(Number($('duplexRate').value)*100),tagline:$('tagline').value,theme:$('theme').value,
    accepting:$('availability').value!=='stop',requireAgent:$('availability').value==='auto'});
};
$('pairRelease').onclick=()=>{if(confirm(t('releaseWarn')))request('pair',{agent:true,release:true});};
$('paymentRule').onclick=()=>request('paymentRule',{strict:$('strict').value==='yes'});
for(const action of ['testState','testStart','testCheck'])$(action).onclick=()=>{diagnostic=null;testView();request(action);};
$('pairAgent').onclick=()=>{if(confirm(t('rekey')))request('pair',{agent:true});};
$('pair').onclick=()=>request('pair');
$('unpair').onclick=()=>request('unpair');
$('copyKey').onclick=async()=>{
  try{await navigator.clipboard.writeText($('link').value);write('copyKey',t('copied'));}
  catch{$('link').select();}
};
render();
request('list');
