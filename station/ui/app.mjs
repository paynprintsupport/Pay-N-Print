import {createPortal} from './portal.mjs';
import { prepareFiles } from './formats.mjs';
import { pagePanel, pageLabels } from './page-tools.mjs';
import { inboxPanel, inboxLabels } from './inbox.mjs';
import { transferPanel, transferLabels } from './transfer.mjs';
import { monitorLabels, canInspect, paintMonitor, checkSheets } from './monitor.mjs';
import { releaseLabels } from './release-labels.mjs';
import { phoneLabels, phonePanel, pairPhone, phonePayload } from './phone.mjs';
import { counterLabels } from './counter-labels.mjs';
import { labels } from './labels.mjs';
import { COLOR_RATES, lineQuote } from './pricing.mjs';
import * as pdfjs from './pdf.mjs';
const $ = (id) => document.getElementById(id);
const embedded = document.documentElement.hasAttribute('data-offline');
const asset = (path) =>
  embedded ? 'https://offline.invalid/' + path : new URL(path, import.meta.url).href;
if (!embedded) pdfjs.GlobalWorkerOptions.workerSrc = asset('pdf.worker.mjs');
Object.assign(labels, pageLabels, inboxLabels, transferLabels, counterLabels, phoneLabels, releaseLabels, monitorLabels);
Object.assign(labels,{
  syncHeading:['Shop status updates','షాపు ఆర్డర్ అప్‌డేట్లు'],
  sync_review:['Inspect print','ప్రింట్ పరిశీలించండి'],
  sync_ready:['Sheets checked','పేపర్లు తనిఖీ చేశారు'],
  sync_collected:['Pickup PIN verified','పికప్ పిన్ సరిపోయింది'],
  sync_synced:['Updated online','ఆన్‌లైన్‌లో మారింది'],
  sync_sending:['Sending status…','స్థితి పంపుతున్నాం…'],
  sync_delayed:['Waiting for the shop connection. Keep Station open.','షాపు కనెక్షన్ కోసం వేచి ఉన్నాం. స్టేషన్ తెరిచి ఉంచండి.'],
  sync_retry:['Update pending. Retry the status or check the shop dashboard. Never print again to update an order.','స్థితి మారలేదు. మళ్లీ అప్‌డేట్ పంపండి లేదా షాపు డ్యాష్‌బోర్డ్ చూడండి. మళ్లీ ప్రింట్ చేయకండి.'],
  sync_manual:['Check the shop dashboard and update the order there. Do not reprint.','షాపు డ్యాష్‌బోర్డ్‌లో ఆర్డర్ చూసి స్థితి మార్చండి. మళ్లీ ప్రింట్ చేయకండి.'],
  retryStatus:['Retry status update','స్థితి మళ్లీ పంపండి'],
  payCheck:['Receipt recorded · payment will be checked again before printing','రసీదు నమోదైంది · ప్రింట్‌కు ముందు చెల్లింపు మళ్లీ తనిఖీ చేస్తాం'],
  payReview:['Check the paper here. Station updates the shop after you confirm the sheets and again after the pickup PIN matches.','ఇక్కడే పేపర్లు తనిఖీ చేయండి. షీట్లు నిర్ధారించాక, పికప్ పిన్ సరిపోయాక షాపుకు స్థితి పంపుతాం.'],
  paymentHeld:['No print sent. Check the payment key, printer and shop dashboard. If already marked Printing, inspect the queue and paper. Do not resubmit.','ప్రింట్ పంపలేదు. చెల్లింపు కీ, ప్రింటర్, డ్యాష్‌బోర్డ్ చూడండి. ప్రింటింగ్ అని ఉంటే క్యూ, పేపర్ పరిశీలించండి. మళ్లీ పంపకండి.'],
});
const search = new URLSearchParams(location.search);
const practice = embedded || search.has('demo') || location.protocol === 'file:';
const phone = !practice && search.has('phone') && location.protocol === 'http:';
const customer = search.has('customer') || practice || phone;
let renderPhone = null;
// Only the tab that received the native approval can dispatch the job.
// The grant is deliberately absent from storage, the document and reports.
let approval = null;
let editorQueue = null,
  manualRef = '',
  counted = null;
let dispatchingId = null;
let clockOffset = 0;
function corrected(result) {
  if (Number.isFinite(result.clock)) {
    clockOffset = result.clock - Date.now();
    delete result.clock;
  }
  return result;
}
const serverNow = () => Date.now() + clockOffset;

const secretName = customer ? 'order-session' : 'station';
let active = null,
  receipt = null,
  orders = [],statusSync = [],
  taking = null,
  changing = false,
  polling = false,
  notice = '',
  generation = 0;
let attempts = 0,
  lockUntil = 0;
let secret = '';
if (!phone && !practice && location.hostname === '127.0.0.1' && location.protocol === 'http:') {
  if (/^#[a-f0-9]{64}$/.test(location.hash)) {
    secret = location.hash.slice(1);
    history.replaceState(null, '', location.pathname + location.search);
    try {
      sessionStorage.setItem(secretName, secret);
    } catch {}
  } else {
    try {
      secret = sessionStorage.getItem(secretName) || '';
    } catch {}
  }
}
const local = Boolean(secret) && !customer;
const W = 1600,
  H = 2264,
  N = W * H;
const ctx = $('preview').getContext('2d', { alpha: false });
const zoom = $('big').getContext('2d', { alpha: false });
let telugu = search.has('te'),
  busy = false,
  copies = 1,
  duplex = false,
  pages = 0,
  index = 0,
  pixels = null;
let queues = [],
  selected = '',
  ticket = '',
  status = 'empty',
  terminal = false,
  job = 0,
  report = null;
let timeout = 0;
const t = (k) => labels[k][Number(telugu)];
const quote = () => lineQuote(pages, copies, 'A4', duplex ? 'double' : 'single',color?COLOR_RATES:undefined);
let color=false;
const editorTools = {
  t,
  hidden: phone,
  canUse: () => !busy && !changing && !active && !receipt && !terminal && !approval && !ticket,
  read: () => ({ pages, copies, duplex, pixels, color }),
};
const pageTools = pagePanel({ ...editorTools, browserPrint:embedded, load: loadDocument, phone: editorTools.hidden });
const updateTransfer = transferPanel({
  ...editorTools,
  admit: local ? admitPass : null,
  apply(job) {
    clearJob();
    ({ pages, copies, duplex, pixels, color=false } = job);
    $('filename').textContent = job.ref + '.pnp';
    invalidate();
    status = 'importedJob';
    showPage(0);
  },
});
const paintPortal=local?createPortal(secret,()=>telugu,()=>queues.find(q=>q.id===selected),(...args)=>updateTransfer.fromAgent(...args)):null;
function language() {
  paintPortal?.();
  document.documentElement.lang = telugu ? 'te' : 'en';
  document.title = 'PayNPrint · ' + t('title');
  $('lang').lang = telugu ? 'en' : 'te';
  $('lang').textContent = telugu ? 'English' : 'తెలుగు';
  for (const el of document.querySelectorAll('[data-i]')) el.textContent = t(el.dataset.i);
  for (const [id, name] of Object.entries({
    minus: 'less',
    plus: 'more',
    back: 'prev',
    next: 'next',
    preview: 'format',
    big: 'format',
  }))
    $(id).setAttribute('aria-label', t(name));
  $('mode').textContent = t(local ? 'local' : 'web');
  $('privacy').textContent = t(local ? 'privacyPC' : 'privacy');
  $('device').hidden = !local;
  $('desk').hidden = !local;
  if(embedded) $('outputLabel').textContent=t('openOutput');
  $('trial').hidden = customer || local;
  $('duplexFixture').hidden = !customer;
  if (customer) {
    document.title = 'PayNPrint · ' + t('orderTitle');
    document.querySelector('h1').textContent = t(receipt ? 'receipt' : 'orderTitle');
    document.querySelector('.heading p').textContent = t(receipt ? 'charge' : 'orderIntro');
    $('mode').textContent = t(practice ? 'web' : 'sign');
    $('privacy').textContent = t(practice ? 'offlineNote' : 'oneOrder');
  }
  if ($('launch').href) {
    const target = new URL($('launch').href);
    if (telugu) target.searchParams.set('te', '');
    else target.searchParams.delete('te');
    $('launch').href = target.href;
  }
  if (phone) {
    $('mobileAlert').hidden = false;
    $('privacy').textContent = t('oneOrder');
    $('mode').textContent = t('fromPhone');
  }
  if (renderPhone) renderPhone();
  drawQueue();
  drawReceipt();
  update();
}
function update() {
  updateTransfer();
  pageTools.update();
  const printer = queues.find((d) => d.id === selected);
  $('printer').replaceChildren(
    new Option(t(queues.length ? 'select' : 'noDevice'), ''),
    ...queues.map((d) => new Option(d.name, d.id)),
  );
  $('printer').value = selected;
  $('driver').textContent = printer
    ? printer.driver + ' · ' + t(printer.status === 'ready' ? (printer.duplex ? 'canDuplex' : 'oneOnly') : printer.status)
    : '';
  $('driver').hidden = !printer;
  $('driver').classList.toggle('problem',!!printer && (printer.status!=='ready' || (duplex&&!printer.duplex)));
  for (const id of [
    'choose',
    'sample',
    'duplexFixture',
    'refresh',
    'printer',
    'single',
    'double',
    'minus',
    'plus',
  ])
    $(id).disabled = busy || terminal;
  $('printer').disabled ||= !queues.length;
  if (printer?.status==='ready' && !printer.duplex) $('double').disabled=true;
  $('clear').disabled = busy;
  $('copies').textContent = copies;
  $('minus').disabled ||= copies === 1 || !pages;
  $('plus').disabled ||= copies >= 3 || pages * (copies + 1) > 10 || !pages;
  $('single').setAttribute('aria-pressed', String(!duplex));
  $('double').setAttribute('aria-pressed', String(duplex));
  const locked=!editorTools.canUse()||(!!pages&&!pageTools.hasSource());
  $('mono').disabled=locked;
  $('colour').disabled=locked||pages>6;
  $('mono').setAttribute('aria-pressed',String(!color));
  $('colour').setAttribute('aria-pressed',String(color));
  $('printFormat').textContent='A4 · '+t(color?'ink':'mono');
  for(const id of ['preview','big'])$(id).setAttribute('aria-label',$('printFormat').textContent);
  let inkText=pages>6?t('inkLimit'):'';
  if(color)inkText=active?.amount?'':t('inkSample')+' · ₹'+COLOR_RATES.A4/100;
  if(printer?.status==='ready'){
    $('driver').textContent+=' · '+t(printer.color?'inkAvailable':'mono');
    if(!printer.color){
      $('colour').disabled=true;
      if(color){inkText=t('noColor');$('driver').classList.add('problem');}
    }
  }
  $('inkInfo').hidden=!inkText;$('inkInfo').textContent=inkText;
  const q = pages ? quote() : {};
  $('sides').textContent = q.impressions || '–';
  $('sheets').textContent = q.sheets || '–';
  $('estimate').textContent = pages ? '₹' + (active?.amount||q.amount) / 100 : '–';
  $('back').disabled = busy || index === 0;
  $('next').disabled = busy || index + 1 >= pages;
  $('page').textContent = pages ? index + 1 + ' / ' + pages : '–';
  $('preview').hidden = !pages;
  $('empty').hidden = !!pages;
  $('zoom').disabled = busy || !pages;
  $('message').textContent = t(status).replace('%', String(job));
  $('message').dataset.tone = ['ready', 'verified', 'submitted', 'simulated', 'importedJob'].includes(status)
    ? 'good'
    : [
          'empty',
          'none',
          'demo',
          'waiting',
          'loading',
          'working',
          'confirming',
          'releasePending',
          'cancelled',
        ].includes(status)
      ? ''
      : 'error';
  $('run').textContent = t(ticket ? 'print' : terminal ? 'end' : 'check');
  $('run').disabled = busy || !pages || (!terminal&&color&&!!printer&&!printer.color);
  $('run').hidden = status === 'submitted';
  $('review').hidden = status !== 'submitted';
  paintMonitor($('editorQueue'), status === 'submitted' ? editorQueue : null, t);
  $('yes').disabled = changing || busy || !canInspect(editorQueue);
  $('approveBox').hidden = !(local && active && !active.pass && ticket && !terminal && !approval);
  $('allowCustomer').disabled = busy || changing || !ticket || !active || !!approval;
  if (local && approval) $('run').disabled = true;
  $('save').hidden = !report || busy;
  if (active) {
    for (const id of ['choose', 'sample', 'duplexFixture', 'single', 'double', 'minus', 'plus'])
      $(id).disabled = true;
  }
  $('locked').hidden = !active;
  if (customer) {
    if (changing)
      for (const id of [
        'choose',
        'sample',
        'duplexFixture',
        'single',
        'double',
        'minus',
        'plus',
        'clear',
      ])
        $(id).disabled = true;
    $('fileConsent').hidden = !phone;
    $('run').textContent = t(phone && changing ? 'transfer' : 'sendOrder');
    $('run').disabled ||= changing || (!secret && !practice) || (phone && !$('isSample').checked);
    $('clear').hidden = !!receipt;
    if (status === 'demo')
      $('message').textContent = t(practice ? 'trySend' : phone ? 'mobileNote' : 'beforeSend');
  }
}
function invalidate() {
  clearTimeout(timeout);
  report = null;
  manualRef = '';
  editorQueue = null;
  counted = null;
  ticket = '';
  status = pages ? (local ? 'waiting' : 'demo') : 'empty';
  job = 0;
}
function clearJob() {
  pageTools.reset();
  active = null;
  $('isSample').checked = false;
  if (pixels) pixels.fill(0);
  pixels = null;
  color=false;
  pages = 0;
  index = 0;
  duplex = false;
  copies = 1;
  terminal = false;
  ctx.clearRect(0, 0, W, H);
  zoom.clearRect(0, 0, W, H);
  $('filename').textContent = '';
  $('file').value = '';
  invalidate();
  update();
}
function showPage(i) {
  index = i;
  const a = ctx.createImageData(W, H);
  for (let j = 0; j < N; j++) {
    const k = j * 4;
    if(color){
      const offset=(i*N+j)*3;
      a.data[k]=pixels[offset];a.data[k+1]=pixels[offset+1];a.data[k+2]=pixels[offset+2];
    }else a.data[k] = a.data[k + 1] = a.data[k + 2] = pixels[i * N + j];
    a.data[k + 3] = 255;
  }
  ctx.putImageData(a, 0, 0);
  update();
}
async function loadDocument(file, fixture = false, settings = {}) {
  if (busy || terminal) return;
  const wantColor=settings.color??color;
  clearJob();
  color=wantColor===true;
  busy = true;
  status = 'loading';
  update();
  let task;
  const scratch = document.createElement('canvas');
  try {
    if (Array.isArray(file)) file = await prepareFiles(file,asset,()=>import('./writer.mjs'));
    if (file?.size > 10 * 1024 * 1024) throw Error('tooLarge');
    const data = new Uint8Array(
      file
        ? await file.arrayBuffer()
        : await (await fetch(asset(fixture ? 'duplex.pdf' : 'test.pdf'))).arrayBuffer(),
    );
    if (!new TextDecoder().decode(data.slice(0, 1024)).includes('%PDF-')) throw Error('badPdf');
    task = pdfjs.getDocument({
      data,
      stopAtErrors: true,
      enableXfa: false,
      isEvalSupported: false,
      cMapUrl: asset('cmaps/'),
      cMapPacked: true,
      standardFontDataUrl: asset('standard_fonts/'),
      wasmUrl: asset('wasm/'),
      iccUrl: asset('iccs/'),
      useSystemFonts: false,
      useWasm: false,
      useWorkerFetch: !embedded,
    });
    const doc = await task.promise;
    if (!doc.numPages || doc.numPages > 1000) throw Error('tooLarge');
    copies = settings.copies ?? (fixture ? 2 : 1);
    duplex = settings.duplex ?? fixture;
    const selection = pageTools.prepare(file, fixture, doc.numPages, settings.value);
    $('filename').textContent =
      file?.name || (fixture ? 'PayNPrint-Duplex.pdf' : 'PayNPrint-Test-A4.pdf');
    if (!selection) {
      status = 'chooseRange';
      return;
    }
    if(color&&selection.length>6)throw Error('inkLimit');
    pixels = new Uint8Array(selection.length * N * (color?3:1));
    scratch.width = W;
    scratch.height = H;
    const c = scratch.getContext('2d', { alpha: false, willReadFrequently: true });
    for (let i = 0; i < selection.length; i++) {
      const page = await doc.getPage(selection[i]);
      const initial = page.getViewport({ scale: 1 });
      const scale = Math.min(W / initial.width, H / initial.height);
      if (!Number.isFinite(scale) || scale <= 0) throw Error('badPdf');
      const viewport = page.getViewport({ scale });
      await page.render({
        canvasContext: c,
        viewport,
        background: 'white',
        transform: [1, 0, 0, 1, (W - viewport.width) / 2, (H - viewport.height) / 2],
      }).promise;
      const rgba = c.getImageData(0, 0, W, H).data;
      for (let j = 0; j < N; j++) {
        const k = j * 4;
        if(color){
          const offset=(i*N+j)*3;
          pixels[offset]=rgba[k];pixels[offset+1]=rgba[k+1];pixels[offset+2]=rgba[k+2];
        }else pixels[i * N + j] = (77 * rgba[k] + 150 * rgba[k + 1] + 29 * rgba[k + 2] + 128) >> 8;
      }
      page.cleanup();
    }
    pages = selection.length;
    invalidate();
    showPage(0);
  } catch (e) {
    clearJob();
    status = ['tooLarge','officeFailed','inkLimit'].includes(e.message) ? e.message : 'badPdf';
  } finally {
    scratch.width = 0;
    if (task) await task.destroy().catch(() => {});
    busy = false;
    update();
  }
}
async function request(action, key = '') {
  const headers = { 'X-PayNPrint-Key': secret };
  if (action !== 'list') {
    headers['Content-Type'] = 'application/octet-stream';
    headers['X-PayNPrint-Plan'] = btoa(JSON.stringify({ printer: selected, pages, copies, duplex,color }));
    if (active) headers['X-PayNPrint-Order'] = active.id;
    if(active?.protected&&action==='print')headers['X-PayNPrint-Agent']=paintPortal?.releaseKey(selected)||'';
    if (key) headers['X-PayNPrint-Ticket'] = key;
  }
  const r = await fetch('/device/' + action, {
    method: 'POST',
    credentials: 'omit',
    redirect: 'error',
    headers,
    body: action === 'list' ? null : pixels,
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
async function refresh() {
  if (!local || busy || terminal) return;
  busy = true;
  invalidate();
  status = 'working';
  update();
  try {
    queues = (await request('list')).printers;
    if (!queues.some((d) => d.id === selected)) selected = '';
    invalidate();
  } catch (e) {
    queues = [];
    selected = '';
    status = Object.hasOwn(labels, e.message) ? e.message : 'access';
  } finally {
    busy = false;
    update();
  }
}
function record() {
  report = {
    station: 'PayNPrint 2.6',color,
    queueState: editorQueue?.state,
    checkedSheets: counted,
    order: active?.id,
    time: new Date().toISOString(),
    mode: local ? 'local' : 'preview',
    result: status,
    windowsJob: job || null,
    pages,
    copies,
    duplex,
    sheets: quote().sheets,
    sampleEstimatePaise: active?.amount ? undefined : quote().amount,
    shopEstimatePaise: active?.amount,
    chargedPaise: 0,
  };
}
async function run() {
  if (customer) {
    await sendOrder();
    return;
  }
  if (changing) return;
  if (busy || !pages) return;
  if (terminal) {
    clearJob();
    return;
  }
  const previous = ticket;
  invalidate();
  busy = true;
  status = previous ? 'confirming' : 'working';
  update();
  try {
    const result = local
      ? await request(previous ? 'print' : 'check', previous)
      : { status: 'simulated' };
    status = result.status;
    if (status === 'ready' && result.ticket) {
      ticket = result.ticket;
      timeout = setTimeout(() => {
        invalidate();
        status = 'expired';
        update();
      }, 300000);
    }
    if (status === 'submitted') {
      job = result.job;
      editorQueue = result.queue;
      manualRef = result.watch || '';
      terminal = true;
    }
  } catch (e) {
    status = Object.hasOwn(labels, e.message) ? e.message : previous ? 'review' : 'access';
    terminal = status === 'review';
  } finally {
    busy = false;
    record();
    update();
    if (active?.protected && status==='submitted')paintPortal?.refreshOrders();
    if (active) await syncCounter();
  }
}
$('lang').onclick = () => {
  telugu = !telugu;
  language();
};
$('choose').onclick = () => $('file').click();
$('file').onchange = () => {
  const files = Array.from($('file').files);
  if (files.length) loadDocument(files);
};
$('sample').onclick = () => loadDocument();
$('duplexFixture').onclick = () => loadDocument(null, true);
$('refresh').onclick = refresh;
$('clear').onclick = clearJob;
$('run').onclick = run;
$('printer').onchange = () => {
  selected = $('printer').value;
  invalidate();
  const d=queues.find(q=>q.id===selected);
  if (d && d.status!=='ready') status=d.status;
  else if(d && color && !d.color)status='noColor';
  else if(d && duplex && !d.duplex) status='simplex';
  update();
};
$('minus').onclick = () => {
  copies--;
  invalidate();
  update();
};
$('plus').onclick = () => {
  copies++;
  invalidate();
  update();
};
for (const id of ['single', 'double'])
  $(id).onclick = () => {
    duplex = id === 'double';
    invalidate();
    update();
  };
for(const mode of ['mono','colour'])$(mode).onclick=()=>{
  const next=mode==='colour';
  if(!editorTools.canUse()||color===next||$(mode).disabled)return;
  if(pageTools.hasSource())pageTools.recolor(next);
  else{color=next;invalidate();update();}
};
$('back').onclick = () => showPage(index - 1);
$('next').onclick = () => showPage(index + 1);
$('zoom').onclick = () => {
  zoom.drawImage($('preview'), 0, 0);
  $('fullpage').textContent = $('page').textContent;
  $('full').showModal();
  $('full').scrollTop = 0;
};
$('close').onclick = () => $('full').close();
function inspectOrder(o) {
  if (busy || changing || !canInspect(o.queue)) return;
  checkSheets(o, t, practice, (count) => orderAction('verify', o, count));
}
$('yes').onclick = () => {
  if (status !== 'submitted' || !canInspect(editorQueue) || busy || changing) return;
  if (active) {
    const o = orders.find((row) => row.id === active.id);
    if (o && ['submitted', 'review'].includes(o.state)) inspectOrder(o);
    return;
  }
  checkSheets({ id: 'Windows #' + job, pages, copies, duplex }, t, false, (count) => {
    if (status !== 'submitted' || !canInspect(editorQueue)) return;
    counted = Number(count);
    status = 'verified';
    record();
    update();
  });
};
$('no').onclick = () => {
  if (active) return orderAction('issue', active);
  status = 'issue';
  record();
  update();
};
$('save').onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'PayNPrint-check.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
};
function summary(o) {
  const q = lineQuote(o.pages, o.copies, 'A4', o.duplex ? 'double' : 'single',o.color?COLOR_RATES:undefined);
  return [
    'A4',
    t(o.color?'ink':'mono'),o.pages + ' × ' + o.copies,
    t(o.duplex ? 'two' : 'one'),
    q.sheets + ' ' + t(q.sheets === 1 ? 'sheet' : 'sheets'),
    t('estimate') + ' ₹' + (o.amount||q.amount) / 100,
  ].join(' · ');
}
function errorKey(e) {
  return Object.hasOwn(labels, e.message) ? e.message : 'sendFailed';
}
function node(parent, tag, value = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = value;
  element.className = className;
  parent.appendChild(element);
  return element;
}
function action(parent, caption, handler, style = '') {
  const b = node(parent, 'button', t(caption), style);
  b.type = 'button';
  b.onclick = handler;
  b.dataset.action = caption;
  return b;
}
async function callCounter(action, order = null, code = '') {
  if (!secret || practice) throw Error('inviteExpired');
  const headers = { 'X-PayNPrint-Key': secret };
  if (order) headers['X-PayNPrint-Order'] = order.id;
  if (code) headers[action === 'verify' ? 'X-PayNPrint-Sheets' : 'X-PayNPrint-Code'] = code;
  if (action === 'list' && manualRef && status === 'submitted') headers['X-PayNPrint-Watch'] = manualRef;
  if (action === 'request') headers['X-PayNPrint-Offer'] = receipt?.offer || '';
  if (action === 'add') {
    headers['Content-Type'] = 'application/octet-stream';
    headers['X-PayNPrint-Plan'] = btoa(JSON.stringify({ pages, copies, duplex,color }));
  }
  const body = action === 'add' ? (phone ? await phonePayload(pixels, headers) : pixels) : null;
  const response = await fetch((phone ? '/phone/' : '/counter/') + action, {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers,
    body,
  });
  if (!response.ok) throw Error((await response.json()).error);
  return action === 'view'
    ? new Uint8Array(await response.arrayBuffer())
    : corrected(await response.json());
}
async function admitPass(job,expectedOrder) {
  if (!local || !editorTools.canUse()) throw Error('occupied');
  changing = true;
  generation++;
  update();
  try {
    const {pages,copies,duplex,ref,verifier,pixels,color=false} = job;
    const result = await fetch('/counter/import-pass', {
      method:'POST', credentials:'omit', redirect:'error',
      headers:{
        'Content-Type':'application/octet-stream', 'X-PayNPrint-Key':secret,
        ...(expectedOrder?.strict?{'X-PayNPrint-Binding':expectedOrder.binding,'X-PayNPrint-Amount':String(expectedOrder.amount)}:expectedOrder?{'X-PayNPrint-Quote':String(expectedOrder.amount)}:{}),
        'X-PayNPrint-Pass':ref, 'X-PayNPrint-Verifier':verifier,
        'X-PayNPrint-Plan':btoa(JSON.stringify({pages,copies,duplex,color})),
      },
      body:pixels,
    });
    const data = await result.json();
    if (!result.ok) throw Error(data.error);
    if (!data.order?.pass || data.order.id !== ref || !!data.order.protected!==!!expectedOrder?.strict) throw Error('changed');
    notice = '';
  } finally {
    changing = false;
    update();
    await syncCounter();
  }
}
async function invite() {
  if (!local) return;
  $('launch').hidden = true;
  $('launch').removeAttribute('href');
  try {
    const result = await callCounter('invite');
    const link = new URL(location.pathname, location.origin);
    link.searchParams.set('customer', '');
    if (telugu) link.searchParams.set('te', '');
    link.hash = result.guest;
    $('launch').href = link.href;
    $('launch').hidden = false;
  } catch (e) {
    if (e.message === 'occupied') {
      setTimeout(invite, 1800);
      return;
    }
    notice = errorKey(e);
    drawQueue();
  }
}
$('launch').onclick = () => {
  setTimeout(invite, 0);
};
function drawStatusSync(){
  const panel=$('statusSync');
  panel.hidden=!statusSync.length;
  panel.replaceChildren();
  if(!statusSync.length)return;
  node(panel,'strong',t('syncHeading'));
  for(const item of [...statusSync].reverse()){
    const row=node(panel,'div','','syncRow');
    row.dataset.state=item.status;
    node(row,'b',item.ref+' · '+t('sync_'+item.event));
    node(row,'span',t('sync_'+item.status));
    if(item.status==='retry')action(row,'retryStatus',async()=>{
      if(changing||busy)return;
      try{await callCounter('resync',{id:item.ref});}
      catch{notice='sync_manual';drawQueue();}
      await syncCounter();
    });
  }
}
function drawQueue() {
  if (!local) return;
  drawStatusSync();
  $('jobs').replaceChildren();
  $('queueSize').textContent = orders.length;
  $('emptyDesk').textContent = t(orders.length ? 'deskNote' : 'noneYet');
  $('counterNotice').textContent = notice ? t(notice) : '';
  for (const o of orders) {
    const row = node($('jobs'), 'div', '', 'orderRow');
    const info = node(row, 'div');
    node(info, 'b', o.id + (o.phone ? ' · ' + t('fromPhone') : ''));
    node(info, 'span', t('q_' + o.state), 'stamp');
    node(info, 'small', summary(o));
    if (o.pass) node(info, 'small', t(o.protected?(o.state==='queued'?'payCheck':'payReview'):'passUnpaid'), 'passMark');
    if (['review', 'submitted'].includes(o.state))
      node(info, 'small', (o.job ? 'Windows #' + o.job + ' · ' : '') + t('retryInDesk'));
    if (o.queue) paintMonitor(node(info, 'div'), o.queue, t);
    if (o.reason) node(info, 'small', t(o.reason));
    if (dispatchingId === o.id) node(info, 'small', t('dispatching'));
    else if (o.release) {
      const paper = o.release.mode === 'paper';
      row.dataset.paper = String(paper);
      const roll = node(info, 'div', '', 'roll');
      node(roll, 'strong', t(paper ? 'realOutput' : 'testOnly'));
      const timer = node(roll, 'span', '', 'timer');
      timer.dataset.until = o.release.until;
      if (paper) node(info, 'small', t(approval?.id === o.id ? 'holdPC' : 'lostTab'));
    }
    const buttons = node(row, 'div', '', 'orderActions');
    if (o.release && dispatchingId !== o.id) action(buttons, 'revoke', () => orderAction('revoke', o));

    if (o.state === 'queued') {
      action(buttons, 'openJob', () => viewOrder(o), 'primary');
      if (!o.pass) action(buttons, 'tryRelease', () => orderAction('practice', o));
      if(!o.protected)action(buttons, 'testPrint', () => orderAction('simulate', o));
    }
    if (['ready', 'simulated'].includes(o.state))
      action(buttons, 'finishOrder', () => collect(o), 'primary');
    if (['submitted', 'review'].includes(o.state))
      action(buttons, 'verifyPaper', () => inspectOrder(o), 'primary').disabled = !canInspect(o.queue);
    if (o.state === 'submitted') action(buttons, 'inspect', () => orderAction('issue', o));
    if (['queued', 'review'].includes(o.state))
      action(
        buttons,
        o.state === 'review' && o.queue ? 'closeReview' : 'cancelOrder',
        () => orderAction('void', o),
        'link',
      ).disabled = !canInspect(o.queue);
  }
  tickRelease();
}
function drawReceipt() {
  if (!customer) return;
  $('editor').hidden = !!receipt;
  $('receipt').hidden = !receipt;
  $('clear').hidden = !!receipt;
  if (!receipt) return;
  const o = receipt.order;
  const done = ['cancelled', 'collected'].includes(o.state);
  $('orderNum').textContent = o.id;
  $('orderSummary').textContent = summary(o);
  $('progress').textContent = t(
    practice && o.queue
      ? 'mq_practice'
      : o.queue && !canInspect(o.queue)
        ? 'mq_' + o.queue.state
        : 'q_' + o.state,
  );
  $('progress').hidden = !!o.queue;
  paintMonitor($('receiptQueue'), o.queue, t, practice ? 'demo' : 'guest');
  $('pinBox').hidden = done;
  $('pickupCode').textContent = done ? '' : receipt.pin;
  $('protect').textContent = t('protect');
  $('receiptHint').textContent = done
    ? t(practice ? 'charge' : 'closeTab')
    : o.state === 'queued' && !practice
      ? t('pending')
      : '';
  $('cancelOrder').hidden = !['queued', 'held', 'requested'].includes(o.state);
  const step = {
    queued: 0,
    held: 1,
    requested: 1,
    submitted: 1,
    review: 1,
    ready: 2,
    simulated: 2,
    collected: 3,
  }[o.state];
  $('orderSteps').hidden = o.state === 'cancelled';
  [...$('orderSteps').children].forEach((el, i) => {
    el.className = i === step ? 'current' : i < step ? 'passed' : '';
    if (i === step) el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  });
  $('releaseBox').hidden = !o.release;
  if (o.reason) $('receiptHint').textContent = t(o.reason);
  if (o.release) {
    const paper = o.release.mode === 'paper';
    $('releaseBox').dataset.paper = String(paper);
    $('releaseType').textContent = t(paper ? 'realOutput' : 'testOnly');
    $('releaseNote').textContent = t(
      o.state === 'requested' ? 'waitDispatch' : paper ? 'customerPaper' : 'customerTest',
    );
    $('releaseTime').dataset.until = o.release.until;
    $('customerStart').hidden = o.state !== 'held';
    $('customerStart').textContent = t(paper ? 'askPaper' : 'askDemo');
    tickRelease();
  } else delete $('releaseTime').dataset.until;

  $('practice').hidden = !practice || done || !!o.release;
  $('practiceHint').hidden = !!o.queue;
  $('practiceHint').textContent = t(o.state === 'queued' ? 'practiceHint14' : 'allowPickup');
  $('practice').hidden ||= o.queue?.state === 'printing';
  $('another').hidden = !practice || !done;
  $('receiptError').textContent = notice ? t(notice) : '';
  $('actions').replaceChildren();
  if (practice && !done) {
    if (o.state === 'queued') {
      action($('actions'), 'tryRefill', () => orderAction('paperTest', o), 'primary');
      action($('actions'), 'tryRelease', () => orderAction('practice', o));
      action($('actions'), 'testPrint', () => orderAction('simulate', o), 'link');
    } else if (o.queue?.state === 'paper')
      action($('actions'), 'refill', () => orderAction('refill', o), 'primary');
    else if (o.queue?.state === 'sent')
      action($('actions'), 'checkSample', () => inspectOrder(o), 'primary');
    else if (o.state === 'simulated') action($('actions'), 'finishOrder', () => collect(o), 'primary');
  }
}
function present(result) {
  receipt = result;
  notice = '';
  clearJob();
  language();
  window.scrollTo(0, 0);
}
async function syncCounter() {
  if (practice || !secret || busy || changing || polling) return;
  if (customer && receipt && ['cancelled', 'collected'].includes(receipt.order.state)) return;
  polling = true;
  const before = generation;
  try {
    const result = await callCounter(local ? 'list' : 'status');
    if (generation !== before || busy || changing) return;
    if (local) {
      if(JSON.stringify(result.statusSync||[])!==JSON.stringify(statusSync)){
        const fresh=(result.statusSync||[]).some(item=>item.status==='synced'&&
          !statusSync.some(prev=>prev.ref===item.ref&&prev.event===item.event&&prev.status==='synced'));
        statusSync=result.statusSync||[];
        drawStatusSync();
        if(fresh)paintPortal?.refreshOrders();
      }
      if (status === 'submitted') {
        const current = active ? result.orders.find((row) => row.id === active.id) : null;
        if (active && !current) clearJob();
        else if (active && current.state === 'ready') {
          status = 'verified';
          record();
          update();
        } else if (active && current.state === 'review') {
          status = 'issue';
          record();
          update();
        } else {
          const q = (active ? current?.queue : result.manual) || { state: 'unknown' };
          if (q.state !== editorQueue?.state) {
            editorQueue = q;
            record();
            update();
          }
        }
      }
      if (notice === 'sendFailed') {
        notice = '';
        drawQueue();
      }
      if (approval) {
        const current = result.orders.find((o) => o.id === approval.id);
        if (!current?.release || current.release.mode !== 'paper') {
          approval = null;
          update();
        } else if (current.state === 'requested') {
          orders = result.orders;
          await dispatchApproved(current);
          return;
        }
      }
      if (JSON.stringify(result.orders) !== JSON.stringify(orders)) {
        orders = result.orders;
        if (active) {
          const current = orders.find((o) => o.id === active.id);
          if (!current || (!terminal && current.state !== 'queued')) clearJob();
        }
        drawQueue();
      }
    } else if (result.order && JSON.stringify(receipt) !== JSON.stringify(result)) present(result);
    else if (phone && notice === 'lostPhone') {
      notice = '';
      drawReceipt();
    }
  } catch (e) {
    if (e.message === 'occupied' || generation !== before) return;
    notice = errorKey(e);
    if (phone && notice === 'sendFailed') notice = 'lostPhone';
    if (customer && (e.message === 'inviteExpired' || e.message === 'pairExpired')) {
      receipt = null;
      secret = '';
      clearJob();
      language();
      status = phone ? 'pairExpired' : 'inviteExpired';
      update();
    } else if (customer) drawReceipt();
    else drawQueue();
  } finally {
    polling = false;
  }
}
async function sendOrder() {
  if (!pages || busy || changing || receipt || (phone && !$('isSample').checked)) return;
  changing = true;
  generation++;
  update();
  try {
    const result = practice
      ? {
          order: { id: 'PN-TEST', pages, copies, duplex, color, state: 'queued' },
          pin: String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0'),
        }
      : await callCounter('add');
    present(result);
  } catch (e) {
    status = phone && errorKey(e) === 'sendFailed' ? 'lostPhone' : errorKey(e);
  } finally {
    changing = false;
    update();
  }
}
async function viewOrder(o) {
  if (busy || changing) return;
  if (terminal && status === 'submitted') {
    notice = 'finishCurrent';
    drawQueue();
    return;
  }
  changing = true;
  generation++;
  clearJob();
  busy = true;
  status = 'loading';
  update();
  try {
    const data = await callCounter('view', o);
    if (data.length !== o.pages * N * (o.color?3:1)) throw Error('invalid');
    active = o;
    color=!!o.color;
    pages = o.pages;
    duplex = o.duplex;
    copies = o.copies;
    pixels = data;
    $('filename').textContent = o.id + ' · A4';
    notice = '';
    invalidate();
    showPage(0);
    $('editor').scrollIntoView({ block: 'start' });
  } catch (e) {
    notice = status = errorKey(e);
  } finally {
    changing = false;
    busy = false;
    drawQueue();
    update();
  }
}
function collect(o) {
  taking = o;
  $('collectID').textContent = o.id;
  $('pinEntry').value = '';
  $('pinEntry').placeholder = t('inputCode');
  $('pinError').textContent = '';
  $('codeDialog').showModal();
  $('pinEntry').focus();
}
$('dismiss').onclick = () => $('codeDialog').close();
$('codeForm').onsubmit = (e) => {
  e.preventDefault();
  orderAction('collect', taking, $('pinEntry').value);
};
function demoAction(kind, code) {
  const o = receipt.order;
  if (kind === 'paperTest' && o.state === 'queued') {
    o.state = 'submitted';
    o.queue = { state: 'paper' };
  } else if (kind === 'refill' && o.queue?.state === 'paper') {
    o.queue.state = 'printing';
    setTimeout(() => {
      if (receipt?.order === o && o.queue?.state === 'printing') {
        o.queue.state = 'sent';
        drawReceipt();
      }
    }, 1800);
  } else if (kind === 'verify' && o.queue?.state === 'sent') {
    if (code !== String(lineQuote(o.pages, o.copies, 'A4', o.duplex ? 'double' : 'single').sheets))
      throw Error('sheetMismatch');
    delete o.queue;
    o.state = 'simulated';
  } else if (kind === 'practice' && o.state === 'queued') {
    o.state = 'held';
    o.reason = '';
    o.release = { mode: 'practice', until: Date.now() + 120000 };
  } else if (
    kind === 'request' &&
    o.state === 'held' &&
    o.release.mode === 'practice' &&
    o.release.until > Date.now()
  ) {
    o.state = 'simulated';
    delete o.release;
  } else if (kind === 'simulate' && o.state === 'queued') o.state = 'simulated';
  else if (kind === 'cancel' && ['held', 'queued'].includes(o.state)) {
    o.state = 'cancelled';
    delete o.release;
  } else if (kind === 'collect' && o.state === 'simulated') {
    if (Date.now() < lockUntil) throw Error('waitPin');
    if (code !== receipt.pin) {
      if (++attempts >= 5) {
        attempts = 0;
        lockUntil = Date.now() + 60000;
        throw Error('waitPin');
      }
      throw Error('wrongPin');
    }
    o.state = 'collected';
  } else throw Error('changed');
  delete o.reason;
  if (['collected', 'cancelled'].includes(o.state)) receipt.pin = '';
  return receipt;
}
async function orderAction(kind, o, code = '') {
  if (busy || changing || !o) return;
  if (
    ['void', 'cancel'].includes(kind) &&
    !window.confirm(t(kind === 'void' && o.state === 'review' ? 'voidReview' : 'confirmCancel'))
  )
    return;
  if (kind === 'request') {
    if (o.state !== 'held' || !o.release || o.release.until <= serverNow()) return;
    if (
      o.release.mode === 'paper' &&
      !window.confirm(t('confirmPaper') + '\n' + o.id + ' · ' + summary(o))
    )
      return;
  }
  changing = true;
  generation++;
  $('confirmPin').disabled = true;
  try {
    const result = practice ? demoAction(kind, code) : await callCounter(kind, o, code);
    notice = '';
    if (kind === 'collect') {
      $('codeDialog').close();
      $('pinEntry').value = '';
    }
    if (customer) present(result);
    else {
      if (kind === 'revoke' && approval?.id === o.id) approval = null;
      if (active?.id === o.id) {
        if (['verify', 'issue'].includes(kind)) {
          status = kind === 'verify' ? 'verified' : 'issue';
          if (kind === 'verify') counted = Number(code);
          terminal = true;
          ticket = '';
          job = o.job || job;
          record();
          update();
        } else clearJob();
      }
      if (kind === 'collect') notice = 'q_collected';
    }
  } catch (e) {
    if (kind === 'collect') {
      $('pinError').textContent = t(errorKey(e));
      $('pinEntry').value = '';
      $('pinEntry').focus();
    } else notice = errorKey(e);
  } finally {
    changing = false;
    $('confirmPin').disabled = false;
    drawQueue();
    drawReceipt();
    update();
    await syncCounter();
  }
}
function tickRelease() {
  if (practice && receipt?.order?.release && receipt.order.release.until <= Date.now()) {
    const o = receipt.order;
    delete o.release;
    o.state = 'queued';
    o.reason = 'releaseExpired';
    drawReceipt();
    return;
  }
  for (const el of document.querySelectorAll('.timer[data-until]')) {
    const seconds = Math.max(0, Math.ceil((Number(el.dataset.until) - serverNow()) / 1000));
    el.textContent =
      String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
    el.dataset.soon = String(seconds <= 20);
    if (el.id === 'releaseTime') {
      $('customerStart').disabled = seconds === 0 || busy || changing;
      if (seconds === 0) $('releaseNote').textContent = t('waitRefresh');
    }
  }
}
async function authorizeCustomer() {
  if (!local || !active || !ticket || busy || changing || terminal || approval) return;
  const previous = ticket;
  const id = active.id;
  generation++;
  busy = true;
  invalidate();
  status = 'releasePending';
  update();
  try {
    const result = corrected(await request('authorize', previous));
    if (
      result.order?.id !== id ||
      result.order.state !== 'held' ||
      result.order.release?.mode !== 'paper' ||
      !result.grant
    )
      throw Error('releaseUnknown');
    approval = { id, grant: result.grant };
    notice = '';
    orders = orders.map((o) => (o.id === id ? result.order : o));
    clearJob();
    drawQueue();
    $('desk').scrollIntoView({ block: 'start' });
  } catch (e) {
    status = Object.hasOwn(labels, e.message) ? e.message : 'releaseUnknown';
  } finally {
    busy = false;
    update();
    await syncCounter();
  }
}
async function dispatchApproved(o) {
  if (!approval || o.id !== approval.id || o.state !== 'requested' || o.release?.mode !== 'paper')
    return;
  // Drop the tab's copy before making the only dispatch attempt. A missing
  // response requires manual inspection of the queue rather than a retry.
  const grant = approval.grant;
  approval = null;
  busy = true;
  generation++;
  dispatchingId = o.id;
  notice = '';
  drawQueue();
  update();
  try {
    const r = await fetch('/device/dispatch', {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      headers: { 'X-PayNPrint-Key': secret, 'X-PayNPrint-Order': o.id, 'X-PayNPrint-Grant': grant },
    });
    const result = await r.json();
    if (!r.ok) throw Error(result.error);
    if (result.status !== 'submitted' || result.order?.id !== o.id) throw Error('releaseUnknown');
    orders = orders.map((row) => (row.id === o.id ? result.order : row));
    notice = 'autoSubmitted';
  } catch (e) {
    notice = Object.hasOwn(labels, e.message) ? e.message : 'releaseUnknown';
  } finally {
    dispatchingId = null;
    busy = false;
    drawQueue();
    update();
  }
}
$('allowCustomer').onclick = authorizeCustomer;
$('customerStart').onclick = () => orderAction('request', receipt?.order);
window.addEventListener('pagehide', () => {
  approval = null;
});

$('cancelOrder').onclick = () => orderAction('cancel', receipt?.order);
$('another').onclick = async () => {
  receipt = null;
  attempts = 0;
  lockUntil = 0;
  clearJob();
  language();
  await loadDocument();
};
$('reload').onclick = () => {
  notice = '';
  drawQueue();
  syncCounter();
  if ($('launch').hidden) invite();
};
$('isSample').onchange = update;
language();
let pairError = 'pairExpired';
if (phone) {
  busy = true;
  update();
  try {
    secret = await pairPhone();
  } catch (e) {
    pairError =
      e.message === 'pairExpired' ? 'pairExpired' : e.message === 'occupied' ? 'occupied' : 'lostPhone';
  } finally {
    busy = false;
  }
}
if (customer && !practice) {
  await syncCounter();
  if (!secret) {
    status = phone ? pairError : 'inviteExpired';
    update();
  } else if (!receipt) await loadDocument();
} else {
  await loadDocument();
  await refresh();
  if (local) {
    renderPhone = phonePanel(secret, t, () => telugu);
    await invite();
    await syncCounter();
    setInterval(invite, 10 * 60 * 1000);
  }
}
if (secret) setInterval(syncCounter, 1800);
setInterval(tickRelease, 500);

async function readInbox(action, session, id) {
  const headers = { 'X-PayNPrint-Key': secret };
  if (session) headers['X-PnP-Session'] = session;
  if (id) headers['X-PnP-Review'] = id;
  const res = await fetch('/device/inbox-' + action, {
    method:'POST', headers, credentials:'omit', redirect:'error', signal:AbortSignal.timeout(22000),
  });
  if (!res.ok) throw Error('inbox');
  return res.json();
}
if (local) {
  $('inboxStart').dataset.i = 'inbox';
  $('inboxStart').textContent = t('inbox');
}
inboxPanel({t,pdfjs,asset,remote:local ? readInbox : null,allowed:local || practice});
