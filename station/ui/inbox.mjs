import { lineQuote } from './pricing.mjs';

export const inboxLabels = {
  inbox: ['Station inbox', 'స్టేషన్ ఇన్‌బాక్స్'],
  inboxDemo: ['Try station inbox', 'స్టేషన్ ఇన్‌బాక్స్ డెమో'],
  inboxTest: ['Paperless demo · Built-in sample only', 'ప్రింట్ లేని డెమో · నమూనా మాత్రమే'],
  inboxConnected: ['Test station · Staff-released orders only', 'టెస్ట్ స్టేషన్ · సిబ్బంది అనుమతించిన ఆర్డర్లు మాత్రమే'],
  inboxWaiting: ['Listening for the next order…', 'తదుపరి ఆర్డర్ కోసం వేచి ఉంది…'],
  inboxLoading: ['Opening the approved sample…', 'నమూనాను తెరుస్తున్నాం…'],
  inboxError: ['Could not confirm the order. Check the connection and try again.', 'ఆర్డర్‌ను నిర్ధారించలేకపోయాం. కనెక్షన్ సరిచూసి మళ్లీ ప్రయత్నించండి.'],
  inboxReview: ['Review every page before finishing the test.', 'పరీక్ష ముగించే ముందు అన్ని పేజీలూ చూడండి.'],
  inboxReady: ['All pages reviewed. No paper or payment required.', 'అన్ని పేజీలు చూశారు. కాగితం, చెల్లింపు అవసరం లేదు.'],
  inboxCompleted: ['Review complete', 'పరిశీలన పూర్తయింది'],
  inboxDone: ['The sample preview was cleared. No print was sent.', 'నమూనా తొలగించాం. ప్రింటర్‌కు పంపలేదు.'],
  inboxTimeout: ['Review time ended. Check the inbox again.', 'సమయం ముగిసింది. ఇన్‌బాక్స్ మళ్లీ చూడండి.'],
  inboxFinish: ['Finish paperless test', 'ప్రింట్ లేకుండా పరీక్ష ముగించండి'],
  inboxRepeat: ['Run again', 'మళ్లీ పరీక్షించండి'],
  inboxNext: ['Check next order', 'తదుపరి ఆర్డర్ చూడండి'],
  inboxRetry: ['Check again', 'మళ్లీ చూడండి'],
  inboxBack: ['Previous', 'వెనుకకు'],
  inboxForward: ['Next page', 'తరువాతి పేజీ'],
  inboxClose: ['Close inbox', 'ఇన్‌బాక్స్ మూసివేయండి'],
  inboxPrice: ['Estimate', 'అంచనా'],
  inboxCount: ['Pages checked', 'చూసిన పేజీలు'],
  inboxSettings: ['Pages × copies', 'పేజీలు × కాపీలు'],
};

export function inboxPanel({ t, pdfjs, asset, remote, allowed = true }) {
  const $ = id => document.getElementById(id);
  const dialog = $('inboxDialog'), start = $('inboxStart'), canvas = $('inboxCanvas');
  const message = id => { $('inboxStatus').textContent = t(id); };
  let revision = 0, poll, expiry, task, job, page = 0, session = '', connected = false;
  const seen = new Set();
  const valid = rev => revision === rev && dialog.open;
  function reset() {
    revision++;
    clearTimeout(poll);
    clearTimeout(expiry);
    if (task) task.destroy().catch(() => {});
    task = job = null;
    page = 0;
    seen.clear();
    canvas.width = canvas.height = 1;
    $('inboxBody').hidden = $('inboxRestart').hidden = $('inboxSuccess').hidden = true;
    $('inboxRef').textContent = '';
  }
  function fail(rev, reason = 'inboxError') {
    if (!valid(rev)) return;
    reset();
    message(reason);
    $('inboxRestart').textContent = t('inboxRetry');
    $('inboxRestart').hidden = false;
  }
  async function render(index, rev) {
    if (!valid(rev) || !task || index < 1 || index > job.pages) return;
    $('inboxPrev').disabled = $('inboxNext').disabled = $('inboxFinish').disabled = true;
    try {
      const doc = await task.promise;
      const p = await doc.getPage(index);
      if (!valid(rev)) return;
      const box = p.getViewport({scale:1});
      const view = p.getViewport({scale:Math.min(860/box.width,1110/box.height)});
      if (!(view.width > 0 && view.height > 0 && view.width <= 861 && view.height <= 1111)) throw Error();
      const temp = document.createElement('canvas');
      temp.width = Math.ceil(view.width);
      temp.height = Math.ceil(view.height);
      await p.render({canvasContext:temp.getContext('2d'), viewport:view, background:'white'}).promise;
      p.cleanup();
      if (!valid(rev)) return;
      canvas.width = temp.width;
      canvas.height = temp.height;
      canvas.getContext('2d').drawImage(temp,0,0);
      temp.width = temp.height = 1;
      page = index;
      seen.add(page);
      $('inboxBody').hidden = false;
      $('inboxPage').textContent = page + ' / ' + job.pages;
      $('inboxVisited').textContent = seen.size + ' / ' + job.pages;
      $('inboxPrev').disabled = index === 1;
      $('inboxNext').disabled = index === job.pages;
      $('inboxFinish').disabled = seen.size !== job.pages;
      message(seen.size === job.pages ? 'inboxReady' : 'inboxReview');
    } catch { fail(rev); }
  }
  async function receive(rev) {
    try {
      let packet, data;
      if (connected) {
        const result = await remote('next', session);
        if (!valid(rev)) return;
        if (!result.job) {
          message('inboxWaiting');
          poll = setTimeout(() => { if (valid(rev)) receive(rev); }, 5000);
          return;
        }
        const {pdf, ...meta} = result.job;
        packet = meta;
        data = Uint8Array.from(atob(pdf), c => c.charCodeAt(0));
        expiry = setTimeout(() => fail(rev,'inboxTimeout'), Math.max(0,packet.remaining-1000));
      } else {
        packet = {id:'DEMO-017',pages:3,copies:2,sides:'double',amount:1200,sheets:4};
        data = new Uint8Array(await (await fetch(asset('duplex.pdf'))).arrayBuffer());
      }
      if (!valid(rev)) return;
      const q = lineQuote(packet.pages,packet.copies,'A4',packet.sides);
      if (q.impressions > 10 || packet.copies > 3 || q.amount !== packet.amount || q.sheets !== packet.sheets) throw Error();
      job = packet;
      task = pdfjs.getDocument({data,stopAtErrors:true,enableXfa:false,isEvalSupported:false,useSystemFonts:false,
        useWorkerFetch:true,useWasm:false,cMapUrl:asset('cmaps/'),cMapPacked:true,standardFontDataUrl:asset('standard_fonts/')});
      if ((await task.promise).numPages !== packet.pages || !valid(rev)) throw Error();
      $('inboxRef').textContent = packet.id.slice(0,8).toUpperCase() + ' · A4 · ' + t(packet.sides === 'double' ? 'two' : 'one');
      $('inboxPlan').textContent = packet.pages + ' × ' + packet.copies;
      $('inboxSheets').textContent = q.sheets;
      $('inboxAmount').textContent = '₹' + q.amount/100;
      await render(1,rev);
    } catch { fail(rev); }
  }
  async function open() {
    if (!allowed) return;
    reset();
    const rev = revision;
    if (!dialog.open) dialog.showModal();
    message('inboxLoading');
    $('inboxMode').textContent = '';
    try {
      const mode = remote ? (await remote('mode')).mode : 'demo';
      if (!valid(rev)) return;
      if (!['demo','station'].includes(mode)) throw Error();
      connected = mode === 'station';
      if (connected && !session) session = crypto.randomUUID().replaceAll('-','');
      $('inboxMode').textContent = t(connected ? 'inboxConnected' : 'inboxTest');
      await receive(rev);
    } catch { fail(rev); }
  }
  $('inboxFinish').onclick = async () => {
    if (!job || seen.size !== job.pages || $('inboxFinish').disabled) return;
    const rev = revision;
    $('inboxPrev').disabled = $('inboxNext').disabled = $('inboxFinish').disabled = true;
    try {
      if (connected) {
        const result = await remote('done',session,job.id);
        if (!valid(rev)) return;
        if (result.id !== job.id || !['simulated','collected'].includes(result.state)) throw Error();
      }
      reset();
      $('inboxSuccess').hidden = false;
      $('inboxRestart').textContent = t(connected ? 'inboxNext' : 'inboxRepeat');
      $('inboxRestart').hidden = false;
      message('inboxDone');
    } catch { fail(rev); }
  };
  start.hidden = !allowed;
  start.onclick = $('inboxRestart').onclick = open;
  $('inboxPrev').onclick = () => render(page-1,revision);
  $('inboxNext').onclick = () => render(page+1,revision);
  $('inboxClose').onclick = () => dialog.close();
  dialog.addEventListener('close',reset);
  window.addEventListener('pagehide', () => { if (dialog.open) dialog.close(); reset(); });
  return open;
}
