import { lineQuote } from './pricing.mjs';

export const monitorLabels = {
  practiceHint14: [
    'Try a paper-out alert, a customer release or a simple pickup. Each test uses ₹0 and no paper.',
    'కాగితం అయిపోయినప్పుడు ఏం చేయాలో, కస్టమర్ ప్రింట్ లేదా డెలివరీ పరీక్షించండి. డబ్బు, కాగితం అవసరం లేదు.',
  ],
  mq_checking: ['Checking the Windows queue', 'విండోస్ క్యూ చూస్తున్నాం'],
  mq_spooling: ['Preparing pages', 'పేజీలు సిద్ధమవుతున్నాయి'],
  mq_waiting: ['Waiting in the queue', 'క్యూలో వేచి ఉంది'],
  mq_printing: ['Printing', 'ప్రింట్ అవుతోంది'],
  mq_paper: ['Out of paper', 'కాగితం అయిపోయింది'],
  mq_offline: ['Printer offline', 'ప్రింటర్ ఆఫ్‌లైన్‌లో ఉంది'],
  mq_paused: ['Queue paused', 'ప్రింట్ క్యూ ఆగింది'],
  mq_fault: ['Printer needs attention', 'ప్రింటర్‌ను తనిఖీ చేయండి'],
  mq_custom: ['Check the printer display', 'ప్రింటర్‌పై సందేశం చూడండి'],
  mq_sent: ['Sent to printer', 'ప్రింటర్‌కు పంపారు'],
  mq_unknown: ['Queue status unavailable', 'క్యూ వివరాలు అందుబాటులో లేవు'],
  mq_removed: ['Removed from queue', 'క్యూ నుంచి తొలగించారు'],
  mq_wait: [
    'Keep this order open. Do not send another copy.',
    'ఈ ఆర్డర్ తెరిచి ఉంచండి. మరో కాపీ పంపవద్దు.',
  ],
  mq_guest: [
    'Please wait for staff to check your order. Do not order again.',
    'సిబ్బంది తనిఖీ చేసే వరకు వేచి ఉండండి. మరో ఆర్డర్ ఇవ్వకండి.',
  ],
  mq_load: [
    'Load A4 paper. Let the existing job continue. Do not resend.',
    'A4 కాగితం పెట్టండి. ఇదే పని కొనసాగనివ్వండి. మళ్లీ పంపకండి.',
  ],
  mq_resolve: [
    'Check the printer and Windows queue. Resolve the issue without resending.',
    'ప్రింటర్, విండోస్ క్యూ చూడండి. మళ్లీ పంపకుండా సమస్యను పరిష్కరించండి.',
  ],
  mq_inspect: [
    'Check the Windows queue and count the sheets in the tray before pickup.',
    'డెలివరీ ముందు విండోస్ క్యూ చూసి ట్రేలోని షీట్లు లెక్కించండి.',
  ],
  mq_practice: ['Practice · No paper or toner', 'పరీక్ష · కాగితం, టోనర్ వాడదు'],
  tryRefill: ['Practice paper refill', 'కాగితం నింపే పరీక్ష'],
  refill: ['Simulate refill', 'కాగితం పెట్టినట్లు పరీక్షించండి'],
  refillNote: [
    'Imagine the tray is empty. Refill it to continue this same test job.',
    'ట్రే ఖాళీ అయిందని ఊహించండి. అదే టెస్ట్ కొనసాగడానికి కాగితం పెట్టినట్లు ఎంచుకోండి.',
  ],
  runningTest: [
    'The same test job is continuing. No printer is connected.',
    'అదే టెస్ట్ కొనసాగుతోంది. ప్రింటర్ కనెక్ట్ కాలేదు.',
  ],
  demoDone: ['Test pages prepared', 'నమూనా పేజీలు సిద్ధం'],
  demoInspect: [
    'Count the sample sheets below, then confirm the total.',
    'క్రింది నమూనా షీట్లు లెక్కించి మొత్తం నిర్ధారించండి.',
  ],
  checkSample: ['Check test sheets', 'నమూనా షీట్లు చూడండి'],
  sheetTitle: ['Check the output', 'ప్రింట్ సరిచూడండి'],
  sheetLayout: [
    'Each box is one A4 sheet. Numbers show the page on each side.',
    'ఒక్కో పెట్టె ఒక A4 షీట్. అంకెలు రెండు వైపుల పేజీలను సూచిస్తాయి.',
  ],
  sheetCopy: ['Copy', 'కాపీ'],
  sheetBlank: ['Blank', 'ఖాళీ'],
  sheetCount: ['How many sheets are in the tray?', 'ట్రేలో ఎన్ని షీట్లు ఉన్నాయి?'],
  sampleCount: ['How many test sheets are shown?', 'ఎన్ని నమూనా షీట్లు కనిపిస్తున్నాయి?'],
  sheetAdvice: [
    'Check both sides, page order and legibility. If anything is missing, close this window and inspect the Windows queue.',
    'పేజీల క్రమం, రెండు వైపులు, అక్షరాలు సరిచూడండి. ఏదైనా తక్కువగా ఉంటే ఈ విండో మూసి విండోస్ క్యూ చూడండి.',
  ],
  sheetMismatch: [
    'The count does not match. Check each copy again.',
    'లెక్క సరిపోలేదు. ప్రతి కాపీ మళ్లీ చూడండి.',
  ],
  sheetConfirm: ['Confirm complete output', 'అన్ని షీట్లు సరిగా వచ్చాయి'],
  sheetTestConfirm: ['Confirm sample count', 'నమూనా లెక్క నిర్ధారించండి'],
  queuePending: [
    'Wait for this job to leave the active queue. Do not resubmit.',
    'పని పూర్తయ్యే వరకు వేచి ఉండండి. మళ్లీ పంపవద్దు.',
  ],
  voidReview: [
    'Close this local order? This does not cancel Windows printing. Check the tray and queue before continuing.',
    'స్థానిక ఆర్డర్ మూసివేయాలా? విండోస్‌లో ప్రింట్ ఆగదు. ముందుగా ట్రే, క్యూ చూడండి.',
  ],
  closeReview: ['Close order', 'ఆర్డర్ మూసివేయండి'],
};
export function canInspect(q) {
  return !q || ['unknown', 'sent', 'removed'].includes(q.state);
}
function put(target, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  target.append(node);
  return node;
}
export function paintMonitor(target, q, t, role = 'staff') {
  target.replaceChildren();
  target.hidden = !q;
  if (!q) return;
  const state = q.state;
  const problem = ['offline', 'paper', 'paused', 'fault', 'custom'].includes(state);
  target.classList.add('monitor');
  target.dataset.tone =
    problem || ['removed', 'unknown'].includes(state)
      ? 'hold'
      : state === 'sent'
        ? 'inspect'
        : 'working';
  const sample = role === 'demo';
  if (sample) put(target, 'small', t('mq_practice'));
  put(target, 'strong', t(sample && state === 'sent' ? 'demoDone' : 'mq_' + state));
  const hint = sample
    ? state === 'paper'
      ? 'refillNote'
      : state === 'printing'
        ? 'runningTest'
        : 'demoInspect'
    : role === 'guest'
      ? 'mq_guest'
      : canInspect(q)
        ? 'mq_inspect'
        : state === 'paper'
          ? 'mq_load'
          : problem
            ? 'mq_resolve'
            : 'mq_wait';
  put(target, 'span', t(hint));
}
export function checkSheets(o, t, practice, onConfirm) {
  const get = (id) => document.getElementById(id);
  const dialog = get('sheetDialog'),
    input = get('sheetEntry'),
    layout = get('sheetLayout');
  const expected = lineQuote(o.pages, o.copies, 'A4', o.duplex ? 'double' : 'single').sheets;
  get('sheetHeading').textContent = practice ? t('checkSample') : t('sheetTitle');
  get('sheetOrder').textContent = o.id;
  get('sheetAdvice').hidden = practice;
  get('sheetQuestion').textContent = t(practice ? 'sampleCount' : 'sheetCount');
  get('sheetConfirm').textContent = t(practice ? 'sheetTestConfirm' : 'sheetConfirm');
  layout.replaceChildren();
  for (let c = 1; c <= o.copies; c++) {
    const group = put(layout, 'div', '');
    put(group, 'b', t('sheetCopy') + ' ' + c);
    for (let i = 1; i <= o.pages; i += o.duplex ? 2 : 1) {
      const piece = put(group, 'span', '');
      put(piece, 'span', i);
      if (o.duplex) put(piece, 'span', i < o.pages ? i + 1 : t('sheetBlank'));
    }
  }
  get('sheetError').textContent = '';
  input.value = '';
  get('sheetClose').onclick = () => dialog.close();
  get('sheetForm').onsubmit = (e) => {
    e.preventDefault();
    const count = input.value.trim();
    if (count !== String(expected)) {
      input.select();
      get('sheetError').textContent = t('sheetMismatch');
      return;
    }
    dialog.close();
    onConfirm(count);
  };
  dialog.showModal();
  dialog.scrollTop = 0;
  input.focus({ preventScroll: true });
}
