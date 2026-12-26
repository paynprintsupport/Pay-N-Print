import { labels } from './labels.mjs';
import { lineQuote } from './pricing.mjs';
import * as pdfjs from './pdf.mjs';
const $ = (id) => document.getElementById(id);
const asset = (path) => new URL(path, import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = asset('pdf.worker.mjs');

let secret = '';
if (location.hostname === '127.0.0.1' && location.protocol === 'http:') {
  if (/^#[a-f0-9]{64}$/.test(location.hash)) {
    secret = location.hash.slice(1);
    history.replaceState(null, '', location.pathname);
    try {
      sessionStorage.setItem('station', secret);
    } catch {}
  } else {
    try {
      secret = sessionStorage.getItem('station') || '';
    } catch {}
  }
}
const local = Boolean(secret);
const W = 1600,
  H = 2264,
  N = W * H;
const ctx = $('preview').getContext('2d', { alpha: false });
const zoom = $('big').getContext('2d', { alpha: false });
let telugu = false,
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
const quote = () => lineQuote(pages, copies, 'A4', duplex ? 'double' : 'single');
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
  $('mode').textContent = t(local ? 'local' : 'web');
  $('privacy').textContent = t(local ? 'privacyPC' : 'privacy');
  $('device').hidden = !local;
  update();
}
function update() {
  const printer = queues.find((d) => d.id === selected);
  $('printer').replaceChildren(
    new Option(t(queues.length ? 'select' : 'noDevice'), ''),
    ...queues.map((d) => new Option(d.name, d.id)),
  );
  $('printer').value = selected;
  $('driver').textContent = printer
    ? printer.driver + (printer.status === 'ready' ? '' : ' · ' + t(printer.status))
    : '';
  $('driver').hidden = !printer;
  for (const id of ['choose', 'sample', 'refresh', 'printer', 'single', 'double', 'minus', 'plus'])
    $(id).disabled = busy || terminal;
  $('printer').disabled ||= !queues.length;
  $('clear').disabled = busy;
  $('copies').textContent = copies;
  $('minus').disabled ||= copies === 1 || !pages;
  $('plus').disabled ||= copies >= 3 || pages * (copies + 1) > 10 || !pages;
  $('single').setAttribute('aria-pressed', String(!duplex));
  $('double').setAttribute('aria-pressed', String(duplex));
  const q = pages ? quote() : {};
  $('sides').textContent = q.impressions || '–';
  $('sheets').textContent = q.sheets || '–';
  $('estimate').textContent = pages ? '₹' + q.amount / 100 : '–';
  $('back').disabled = busy || index === 0;
  $('next').disabled = busy || index + 1 >= pages;
  $('page').textContent = pages ? index + 1 + ' / ' + pages : '–';
  $('preview').hidden = !pages;
  $('empty').hidden = !!pages;
  $('zoom').disabled = busy || !pages;
  $('message').textContent = t(status).replace('%', String(job));
  $('message').dataset.tone = ['ready', 'verified', 'submitted', 'simulated'].includes(status)
    ? 'good'
    : ['empty', 'none', 'demo', 'waiting', 'loading', 'working', 'confirming', 'cancelled'].includes(
          status,
        )
      ? ''
      : 'error';
  $('run').textContent = t(ticket ? 'print' : terminal ? 'end' : 'check');
  $('run').disabled = busy || !pages;
  $('run').hidden = status === 'submitted';
  $('review').hidden = status !== 'submitted';
  $('save').hidden = !report || busy;
}
function invalidate() {
  clearTimeout(timeout);
  report = null;
  ticket = '';
  status = pages ? (local ? 'waiting' : 'demo') : 'empty';
  job = 0;
}
function clearJob() {
  if (pixels) pixels.fill(0);
  pixels = null;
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
    a.data[k] = a.data[k + 1] = a.data[k + 2] = pixels[i * N + j];
    a.data[k + 3] = 255;
  }
  ctx.putImageData(a, 0, 0);
  update();
}
async function loadDocument(file) {
  if (busy || terminal) return;
  clearJob();
  busy = true;
  status = 'loading';
  update();
  let task;
  const scratch = document.createElement('canvas');
  try {
    if (file?.size > 10 * 1024 * 1024) throw Error('tooLarge');
    const data = new Uint8Array(
      file ? await file.arrayBuffer() : await (await fetch(asset('test.pdf'))).arrayBuffer(),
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
    });
    const doc = await task.promise;
    if (!doc.numPages || doc.numPages > 10) throw Error('tooLarge');
    pixels = new Uint8Array(doc.numPages * N);
    scratch.width = W;
    scratch.height = H;
    const c = scratch.getContext('2d', { alpha: false, willReadFrequently: true });
    for (let i = 0; i < doc.numPages; i++) {
      const page = await doc.getPage(i + 1);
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
        pixels[i * N + j] = (77 * rgba[k] + 150 * rgba[k + 1] + 29 * rgba[k + 2] + 128) >> 8;
      }
      page.cleanup();
    }
    pages = doc.numPages;
    $('filename').textContent = file?.name || 'PayNPrint-Test-A4.pdf';
    invalidate();
    showPage(0);
  } catch (e) {
    clearJob();
    status = e.message === 'tooLarge' ? 'tooLarge' : 'badPdf';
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
    headers['X-PayNPrint-Plan'] = btoa(JSON.stringify({ printer: selected, pages, copies, duplex }));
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
    station: 'PayNPrint 1.0',
    time: new Date().toISOString(),
    mode: local ? 'local' : 'preview',
    result: status,
    windowsJob: job || null,
    pages,
    copies,
    duplex,
    sheets: quote().sheets,
    sampleEstimatePaise: quote().amount,
    chargedPaise: 0,
  };
}
async function run() {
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
      terminal = true;
    }
  } catch (e) {
    status = Object.hasOwn(labels, e.message) ? e.message : previous ? 'review' : 'access';
    terminal = status === 'review';
  } finally {
    busy = false;
    record();
    update();
  }
}
$('lang').onclick = () => {
  telugu = !telugu;
  language();
};
$('choose').onclick = () => $('file').click();
$('file').onchange = () => {
  const f = $('file').files[0];
  if (f) loadDocument(f);
};
$('sample').onclick = () => loadDocument();
$('refresh').onclick = refresh;
$('clear').onclick = clearJob;
$('run').onclick = run;
$('printer').onchange = () => {
  selected = $('printer').value;
  invalidate();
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
$('back').onclick = () => showPage(index - 1);
$('next').onclick = () => showPage(index + 1);
$('zoom').onclick = () => {
  zoom.drawImage($('preview'), 0, 0);
  $('fullpage').textContent = $('page').textContent;
  $('full').showModal();
  $('full').scrollTop = 0;
};
$('close').onclick = () => $('full').close();
for (const id of ['yes', 'no'])
  $(id).onclick = () => {
    status = id === 'yes' ? 'verified' : 'issue';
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
language();
await loadDocument();
await refresh();
