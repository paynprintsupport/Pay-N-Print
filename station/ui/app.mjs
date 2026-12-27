import { prepareFiles } from './formats.mjs';
import { pagePanel, pageLabels } from './page-tools.mjs';
import { inboxPanel, inboxLabels } from './inbox.mjs';
import { transferPanel, transferLabels } from './transfer.mjs';
import { paymentLabels, beforeQueue, paymentStep, key, snapshot, restore } from './payment-demo.mjs';
import { monitorLabels, canInspect, paintMonitor, checkSheets } from './monitor.mjs';
import { releaseLabels } from './release-labels.mjs';
import { counterLabels } from './counter-labels.mjs';
import { labels } from './labels.mjs';
import { COLOR_RATES, lineQuote, shopQuote } from './pricing.mjs';
import * as pdfjs from './pdf.mjs';
const $ = (id) => document.getElementById(id);

// Public, browser-only version of the v2.5 exercise. No station connection.
const asset = (path) => new URL(path, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = asset('pdf.worker.mjs');
Object.assign(labels, pageLabels, inboxLabels, transferLabels, counterLabels, releaseLabels, monitorLabels, paymentLabels, {
  title: ['Print tool', 'ప్రింట్ టూల్'],
  intro: [
    'Choose a printer in your phone or computer’s print dialog. USB, Wi-Fi and shared printers are supported through your device.',
    'మీ ఫోన్ లేదా కంప్యూటర్‌లో సెటప్ చేసిన ప్రింటర్‌ను ప్రింట్ డైలాగ్‌లో ఎంచుకోండి. USB, Wi-Fi, నెట్‌వర్క్ ప్రింటర్లు వాడవచ్చు.',
  ],
  backHome: ['Calculator', 'కాలిక్యులేటర్'],
  duplexSample: ['Try 3 pages · 2 copies · both sides', '3 పేజీల పరీక్ష · 2 కాపీలు · రెండు వైపులా'],
  sendOrder: ['Start demo order · ₹0', 'డెమో ఆర్డర్ ప్రారంభించండి · ₹0'],
  web: ['On this device', 'ఈ పరికరంలో'],
  sheets: ['Sheets', 'షీట్లు'],
  receipt: ['Demo ticket', 'డెమో టికెట్'],
  trySend: [
    'The demo order is for practice and sends nothing to a printer.',
    'డెమో ఆర్డర్ సాధన కోసం మాత్రమే. ప్రింటర్‌కు ఏదీ వెళ్లదు.',
  ],
  protect: [
    'Use these six digits at the pickup step in this demo.',
    'ఈ డెమోలో పికప్ కోసం ఈ ఆరు అంకెలు వాడండి.',
  ],
  operatorDemo: ['Choose a practice step', 'పరీక్షను ఎంచుకోండి'],
});
let telugu = true;
const chosen = new URLSearchParams(location.search).get('lang');
try {
  telugu = JSON.parse(localStorage.getItem('pnp.language')) !== 'en';
} catch {}
if (chosen === 'te' || chosen === 'en') {
  telugu = chosen === 'te';
  try {
    localStorage.setItem('pnp.language', JSON.stringify(chosen));
  } catch {}
}
let pages = 0,
  copies = 1,
  duplex = false,
  index = 0,
  pixels = null,
  receipt = null,
  busy = false,
  status = 'empty',
  attempts = 0,
  lockUntil = 0;

const serverNow = () => Date.now();
const W = 1600,
  H = 2264,
  N = W * H;
const ctx = $('preview').getContext('2d', { alpha: false });
const zoom = $('big').getContext('2d', { alpha: false });
const t = (k) => labels[k][Number(telugu)];
const slug=/^\/([a-z][a-z0-9-]{1,30}[a-z0-9])\/?$/.exec(location.pathname)?.[1];
const outlet=slug&&slug!=='demo' ? await (await import('./shop-order.mjs')).outlet(slug,()=>telugu) : null;
if(outlet)labels.passWarning=['Pickup code only · Check order status separately','పికప్ పిన్ మాత్రమే · ఆర్డర్ స్థితి విడిగా చూడండి'];
const pricedMedia =()=>outlet?'A4':normalMedia();
const normalMedia = () => ['A4','Letter','Legal'].includes($('media').value)?$('media').value:'A4';
const quote = () => outlet?shopQuote(pages,copies,duplex?'double':'single',outlet,color):lineQuote(pages,copies,pricedMedia(),duplex?'double':'single',color?COLOR_RATES:undefined);
let color=false;
const editorTools = {
  t,
  hidden: false,
  canUse: () => !busy && !receipt,
  read: () => ({ pages, copies, duplex, pixels, color }),
};
const pageTools = pagePanel({ ...editorTools, load: loadDocument, phone: editorTools.hidden });
const updateTransfer = transferPanel({
  ...editorTools, outlet,
  apply(job) {
    clearJob();
    ({ pages, copies, duplex, pixels, color=false } = job);
    $('filename').textContent = job.ref + '.pnp';
    invalidate();
    status = 'importedJob';
    showPage(0);
  },
});
function language() {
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

  $('mode').textContent = t('web');
  $('privacy').textContent = t('offlineNote');
  document.querySelector('h1').textContent = t(receipt ? 'receipt' : 'title');
  document.querySelector('.heading p').textContent = t(receipt ? 'charge' : 'intro');
  drawReceipt();
  update();
  outlet?.paint();
}
function update() {
  updateTransfer();
  pageTools.update();
  for (const id of ['choose', 'sample', 'duplexFixture', 'single', 'double', 'clear'])
    $(id).disabled = busy;
  if(outlet&&!outlet.duplex){$('double').disabled=true;$('duplexFixture').hidden=true;}
  $('minus').disabled = busy || copies === 1 || !pages;
  $('plus').disabled = busy || copies >= (outlet?.maxCopies||3) || !pages || pages * (copies + 1) > (outlet?.maxSides||10);
  if(outlet&&(outlet.maxCopies<2||outlet.maxSides<6))$('duplexFixture').hidden=true;
  $('copies').textContent = copies;
  for (const id of ['single', 'double'])
    $(id).setAttribute('aria-pressed', String((id === 'double') === duplex));
  const locked=!editorTools.canUse()||(!!pages&&!pageTools.hasSource());
  $('mono').disabled=locked;
  $('colour').disabled=locked||pages>6;
  $('mono').setAttribute('aria-pressed',String(!color));
  $('colour').setAttribute('aria-pressed',String(color));
  $('printFormat').textContent='A4 · '+t(color?'ink':'mono');
  for(const id of ['preview','big'])$(id).setAttribute('aria-label',$('printFormat').textContent);
  let inkText=pages>6?t('inkLimit'):'';
  $('inkModes').hidden=!!outlet&&!outlet.colorRate;
  if(outlet&&!outlet.colorRate)inkText='';
  if(outlet&&!outlet.colorDuplex){
    if(color)$('double').disabled=true;
    if(duplex&&outlet.colorRate){$('colour').disabled=true;inkText=t('inkOne');}
  }
  if(color)inkText=t(outlet?'inkRate':'inkSample')+' · ₹'+(outlet?.colorRate||COLOR_RATES.A4)/100;
  $('inkInfo').hidden=!inkText;$('inkInfo').textContent=inkText;
  const q = pages ? quote() : {};
  $('sides').textContent = q.impressions || '–';
  $('sheets').textContent = q.sheets || '–';
  $('estimate').textContent = pages ? '₹' + q.amount / 100 : '–';
  $('rateLabel').textContent=pricedMedia()+' · '+t('estimate');
  $('back').disabled = busy || index === 0;
  $('next').disabled = busy || index + 1 >= pages;
  $('page').textContent = pages ? index + 1 + ' / ' + pages : '–';
  $('preview').hidden = !pages;
  $('empty').hidden = !!pages;
  $('zoom').disabled = busy || !pages;
  $('message').textContent = outlet&&status==='demo'?'':t(status === 'demo' ? 'trySend' : status);
  $('message').dataset.tone = ['tooLarge', 'badPdf'].includes(status) ? 'error' : '';
  $('delay').disabled = $('run').disabled = busy || !pages || !!receipt;
}
function invalidate() {
  status = pages ? 'demo' : 'empty';
}
$('media').addEventListener('change',update);
function clearJob() {
  $('media').value='A4';
  $('otherSize').hidden=true;
  pageTools.reset();
  if (pixels) pixels.fill(0);
  pixels = null;
  color=false;
  pages = 0;
  index = 0;
  duplex = false;
  copies = 1;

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
  if (busy || receipt) return;
  const wantColor=settings.color??color;
  clearJob();
  color=wantColor===true;
  busy = true;
  status = 'loading';
  update();
  let task;
  const scratch = document.createElement('canvas');
  try {
    if(['A4','Letter','Legal'].includes(settings.paper))$('media').value=settings.paper;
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
      useWorkerFetch: true,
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

$('lang').onclick = () => {
  telugu = !telugu;
  try {
    localStorage.setItem('pnp.language', JSON.stringify(telugu ? 'te' : 'en'));
  } catch {}
  history.replaceState(null, '', location.pathname+(telugu?'?lang=te':'?lang=en'));
  language();
};
$('choose').onclick = () => $('file').click();
$('file').onchange = () => {
  const files = Array.from($('file').files);
  if (files.length) loadDocument(files);
};
$('sample').onclick = () => loadDocument();
$('duplexFixture').onclick = () => loadDocument(null, true);

$('clear').onclick = clearJob;
function newPin() {
  return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
}
function startOrder(delayed) {
  if (!pages || busy || receipt) return;
  receipt = {
    order: { id: 'PN-TEST', pages, copies, duplex, color, state: delayed ? 'waiting' : 'queued', started: Date.now() },
    pin: delayed ? '' : newPin(),
  };
  clearJob();
  language();
  window.scrollTo(0, 0);
}
$('run').onclick = () => startOrder(false);
$('delay').onclick = () => startOrder(true);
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
  if (busy || !canInspect(o.queue)) return;
  checkSheets(o, t, true, (count) => orderAction('verify', o, count));
}
function summary(o) {
  const q = lineQuote(o.pages, o.copies, 'A4', o.duplex ? 'double' : 'single',o.color?COLOR_RATES:undefined);
  return [
    'A4',
    t(o.color?'ink':'mono'),o.pages + ' × ' + o.copies,
    t(o.duplex ? 'two' : 'one'),
    q.sheets + ' ' + t(q.sheets === 1 ? 'sheet' : 'sheets'),
    t('estimate') + ' ₹' + q.amount / 100,
  ].join(' · ');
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
function saveDemo(order) {
  try {
    const data = snapshot(order);
    if (!data) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, data);
    return !!data;
  } catch {
    return false;
  }
}
function drawPayment(order) {
  const controls = $('paymentControls');
  controls.replaceChildren();
  $('paymentDemo').hidden = !beforeQueue(order);
  $('tabHint').hidden = !saveDemo(order);
  if (!beforeQueue(order)) return;
  const waiting = order.state === 'waiting';
  const label = waiting ? 'delayed' : order.repeated ? 'ignored' : 'once';
  $('paymentTitle').textContent = t(label + 'Title');
  $('paymentText').textContent = t(label + 'Text');
  function advancePayment(kind) {
    if (receipt?.order !== order) return;
    const next = paymentStep(order, kind);
    if (next.state === 'queued') receipt.pin = newPin();
    receipt.order = next;
    drawReceipt();
    const focus = controls.querySelector('button') || $('progress');
    focus.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
  if (waiting) action(controls, 'checkStatus', () => advancePayment('check'), 'primary');
  else {
    action(controls, 'asStaff', () => advancePayment('approve'), 'primary');
    if (!order.repeated) action(controls, 'again', () => advancePayment('check'));
  }
}

function drawReceipt() {
  $('editor').hidden = !!receipt;
  $('receipt').hidden = !receipt;
  $('clear').hidden = !!receipt;
  if (!receipt) return;
  const o = receipt.order;
  const done = ['cancelled', 'collected'].includes(o.state);
  drawPayment(o);
  const awaiting = beforeQueue(o);
  $('progress').classList.toggle('waiting', o.state === 'waiting');
  $('orderNum').textContent = o.id;
  $('orderSummary').textContent = summary(o);
  $('progress').textContent = o.queue ? '' : t('q_' + o.state);
  $('progress').hidden = !!o.queue;
  paintMonitor($('receiptQueue'), o.queue, t, 'demo');
  $('pinBox').hidden = done || awaiting;
  $('pickupCode').textContent = done ? '' : receipt.pin;
  $('protect').textContent = t('protect');
  $('receiptHint').textContent = done ? t('charge') : '';
  $('cancelOrder').hidden = !awaiting && !['queued', 'held'].includes(o.state);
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
  $('orderSteps').hidden = awaiting || o.state === 'cancelled';
  [...$('orderSteps').children].forEach((el, i) => {
    el.className = i === step ? 'current' : i < step ? 'passed' : '';
    if (i === step) el.setAttribute('aria-current', 'step');
    else el.removeAttribute('aria-current');
  });
  $('releaseBox').hidden = !o.release;
  if (o.reason) $('receiptHint').textContent = t(o.reason);
  if (o.release) {
    $('releaseType').textContent = t('testOnly');
    $('releaseNote').textContent = t('customerTest');
    $('releaseTime').dataset.until = o.release.until;
    $('customerStart').textContent = t('askDemo');
    tickRelease();
  } else delete $('releaseTime').dataset.until;

  $('practice').hidden = awaiting || done || !!o.release;
  $('practiceHint').hidden = !!o.queue;
  $('practiceHint').textContent = t(o.state === 'queued' ? 'practiceHint14' : 'allowPickup');
  $('practice').hidden ||= o.queue?.state === 'printing';
  $('another').hidden = !done;
  $('receiptError').textContent = '';
  $('actions').replaceChildren();
  if (!done) {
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
function collect(o) {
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
  orderAction('collect', receipt.order, $('pinEntry').value);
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
  else if (kind === 'cancel' && (beforeQueue(o) || ['held', 'queued'].includes(o.state))) {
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

function orderAction(kind, o, code = '') {
  if (!o || o !== receipt?.order || busy) return;
  if (kind === 'cancel' && !window.confirm(t('confirmCancel'))) return;
  try {
    demoAction(kind, code);
    if (kind === 'collect') $('codeDialog').close();
    drawReceipt();
    window.scrollTo(0, 0);
  } catch (e) {
    const error = t(Object.hasOwn(labels, e.message) ? e.message : 'changed');
    if (kind === 'collect') {
      $('pinError').textContent = error;
      $('pinEntry').value = '';
      $('pinEntry').focus();
    } else $('receiptError').textContent = error;
  }
}
function tickRelease() {
  if (receipt?.order?.release && receipt.order.release.until <= Date.now()) {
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
      $('customerStart').disabled = seconds === 0 || busy;
      if (seconds === 0) $('releaseNote').textContent = t('waitRefresh');
    }
  }
}

$('customerStart').onclick = () => orderAction('request', receipt?.order);
$('cancelOrder').onclick = () => orderAction('cancel', receipt?.order);
$('another').onclick = () => {
  receipt = null;
  attempts = 0;
  lockUntil = 0;
  language();
  window.scrollTo(0, 0);
  loadDocument();
};
const handoff = /^#prepare-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(location.hash)
  ? location.hash.slice(1) : '';
if (handoff) history.replaceState(null, '', location.pathname + location.search);

async function openFromCalculator(name) {
  busy = true;
  status = 'loading';
  update();
  let channel, timer;
  try {
    channel = new BroadcastChannel(name);
    const job = await new Promise((resolve, reject) => {
      timer = setTimeout(reject, 8000);
      channel.onmessage = e => {
        if (e.origin === location.origin) resolve(e.data);
      };
      channel.postMessage('ready');
    });
    if (!(job?.file instanceof File) || !Number.isInteger(job.copies) ||
        job.copies < 1 || job.copies > 3 || typeof job.duplex !== 'boolean') throw Error();
    busy = false;
    await loadDocument(job.file, false, {copies:job.copies, duplex:job.duplex,paper:job.paper,color:job.color===true});
  } catch {
    busy = false;
    status = 'handoffFailed';
    update();
  } finally {
    clearTimeout(timer);
    channel?.close();
  }
}

if (!handoff&&!outlet) try {
  const saved = restore(sessionStorage.getItem(key));
  if (saved) receipt = { order: saved, pin: '' };
  else sessionStorage.removeItem(key);
} catch {}
language();
if(!outlet){
  if (handoff) await openFromCalculator(handoff);
  else if (!receipt) await loadDocument();
}
setInterval(tickRelease, 500);

const openInbox = inboxPanel({t,pdfjs,asset});
if (!outlet&&new URLSearchParams(location.search).get('inbox') === '1') openInbox();
