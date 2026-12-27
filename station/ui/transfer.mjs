import { passLabels, passImage } from './pass.mjs';
import { COLOR_RATES, lineQuote } from './pricing.mjs';
import { packJob, unpackJob } from './portable.mjs';

export const transferLabels = {
  ...passLabels,
  savePortable: ['Save for Windows', 'Windows కోసం సేవ్'],
  openPortable: ['Open .pnp file', '.pnp ఫైల్ తెరవండి'],
  transferTitle: ['Take this job to Windows', 'Windowsలో ఈ పనిని తెరవండి'],
  transferWait: ['Preparing the file…', 'ఫైల్ సిద్ధమవుతోంది…'],
  transferSteps: [
    'Keep the code separately. On the PC, choose Open .pnp file in PayNPrint Station 2.6 and enter this code.',
    'కోడ్‌ను వేరుగా ఉంచండి. PCలో PayNPrint Station 2.6 తెరిచి .pnp ఫైల్ ఎంచుకుని ఈ కోడ్ ఇవ్వండి.',
  ],
  transferPrivacy: [
    'Anyone with both can view the pages. Closing this window clears the code. No payment or print is authorized.',
    'ఫైల్, కోడ్ రెండూ ఉంటే పేజీలు చూడవచ్చు. ఈ విండో మూసేస్తే కోడ్ పోతుంది. చెల్లింపు లేదా ప్రింట్ అనుమతి లేదు.',
  ],
  transferCode: ['File opening code', 'ఫైల్ తెరిచే కోడ్'],
  copyPortable: ['Copy code', 'కోడ్ కాపీ చేయండి'],
  copiedPortable: ['Copied', 'కాపీ అయింది'],
  manualCopy: ['Select and copy the code manually.', 'కోడ్ ఎంచుకుని కాపీ చేయండి.'],
  downloadPortable: ['Download .pnp file', '.pnp డౌన్‌లోడ్'],
  unlockTitle: ['Open a Windows print file', 'Windows ప్రింట్ ఫైల్ తెరవండి'],
  unlockNote: [
    'Use the code saved with this file. It is different from the six-digit pickup code. Review all pages before printing.',
    'ఈ ఫైల్ కోసం సేవ్ చేసిన కోడ్ ఇవ్వండి. పికప్ కోసం ఇచ్చిన ఆరు అంకెల కోడ్ వేరు. ప్రింట్ చేసే ముందు ప్రతి పేజీ చూడండి.',
  ],
  openPreview: ['Open preview', 'పేజీలు చూడండి'],
  badPortable: [
    'Cannot open this job. Check the file and code, then try again.',
    'ఫైల్ తెరవలేదు. ఫైల్, కోడ్ సరిచూసి మళ్లీ ప్రయత్నించండి.',
  ],
  packFailed: ['Cannot save the job. Try a smaller sample in Edge or Chrome.',
    'సేవ్ కాలేదు. Edge లేదా Chromeలో చిన్న నమూనాతో ప్రయత్నించండి.'],
  transferClose: ['Close', 'మూసివేయండి'],
  importedJob: [
    'File opened. Check the pages and settings. This file is not proof of payment.',
    'ఫైల్ తెరిచాం. పేజీలు, సెట్టింగులు సరిచూడండి. ఈ ఫైల్ చెల్లింపుకు రుజువు కాదు.',
  ],
};

export function transferPanel({ t, canUse, read, apply, hidden, admit }) {
  const $ = id => document.getElementById(id);
  const save = $('pack'), open = $('unpack'), file = $('portableInput');
  const dialog = $('portableDialog'), field = $('portableCode'), download = $('portableDownload');
  const copy = $('portableCopy'), unlock = $('portableUnlock'), note = $('portableStatus');
  const supported = !hidden && !!globalThis.crypto?.subtle && typeof CompressionStream === 'function' &&
    typeof DecompressionStream === 'function';
  $('transferTools').hidden = !supported;
  const passButton = $('makePass'), card = $('passSave'), confirm = $('passImport');
  let prepared = null, cardURL = '';
  function details(job) {
    const q = lineQuote(job.pages, job.copies, 'A4', job.duplex ? 'double' : 'single',job.color?COLOR_RATES:undefined);
    const plan = 'A4 · ' + t(job.color?'ink':'mono')+' · '+job.pages + ' × ' + job.copies + ' · ' + t(job.duplex ? 'two' : 'one');
    const price = t('sheets') + ' · ' + q.sheets + '   /   ' + t('estimate') + ' ₹' + q.amount / 100;
    return {plan, price};
  }
  let pending = null, url = '', revision = 0;

  let expectedOrder=null;
  function reset() {
    expectedOrder=null;
    revision++;
    if (prepared) prepared.pixels.fill(0);
    prepared = null;
    if (cardURL) URL.revokeObjectURL(cardURL);
    cardURL = '';
    card.removeAttribute('href');
    card.removeAttribute('download');
    $('passPin').textContent = $('passPlan').textContent = '';
    $('passTicket').hidden = $('passConfirm').hidden = true;
    confirm.disabled = false;
    if (url) URL.revokeObjectURL(url);
    url = '';
    pending = null;
    field.value = '';
    file.value = '';
    download.removeAttribute('href');
    download.removeAttribute('download');
    note.textContent = '';
  }
  dialog.addEventListener('close', reset);
  $('portableClose').onclick = () => dialog.close();
  function begin(input) {
    reset();
    pending = input;
    $('portableTitle').textContent = t(input ? 'unlockTitle' : 'transferTitle');
    $('portableNote').textContent = t(input ? 'unlockNote' : 'transferSteps');
    $('portableSecret').hidden = !input;
    field.readOnly = !input;
    unlock.hidden = !input;
    copy.hidden = !!input;
    download.hidden = !!input;
    copy.textContent = t('copyPortable');
    $('portableWarning').hidden = !!input;
    note.textContent = input ? '' : t('transferWait');
    dialog.showModal();
    if (input) field.focus();
    return revision;
  }

  save.onclick = () => create(false);
  passButton.onclick = () => create(true);
  async function create(withPass) {
    if (!supported || !canUse() || !read().pixels || dialog.open) return;
    const current = begin(null);
    if (withPass) {
      $('portableTitle').textContent = t('passTitle');
      $('portableNote').textContent = t('passSend');
      $('portableWarning').hidden = true;
    }
    try {
      const job = read();
      const result = await packJob(job, withPass);
      if (revision !== current || !dialog.open) return;
      if (withPass) {
        const {plan, price} = details(job);
        const img = await passImage(t, result, plan, price);
        if (revision !== current || !dialog.open) return;
        card.href = cardURL = URL.createObjectURL(img);
        card.download = result.ref + '-pickup.png';
        $('passPin').textContent = result.pin;
        $('passPlan').textContent = plan + ' · ' + price;
        $('passTicket').hidden = false;
      }
      if (revision !== current || !dialog.open) return;
      url = URL.createObjectURL(result.file);
      download.href = url;
      download.download = result.ref + '.pnp';
      field.value = result.code;
      note.textContent = result.ref + '.pnp  ·  ' + Math.ceil(result.file.size / 1024) + ' KB';
      $('portableSecret').hidden = false;
      copy.focus();
    } catch {
      if (revision === current) note.textContent = t('packFailed');
    }
  };
  copy.onclick = async () => {
    const current = revision;
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
      if (current === revision) copy.textContent = t('copiedPortable');
    } catch {
      if (current === revision) note.textContent = t('manualCopy');
    }
  };
  open.onclick = () => {
    if (supported && canUse() && !dialog.open) file.click();
  };
  file.onchange = () => {
    if (supported && canUse() && file.files[0] && !dialog.open) begin(file.files[0]);
    file.value = '';
  };
  field.onkeydown = e => {
    if (e.key === 'Enter' && pending) {
      e.preventDefault();
      unlock.click();
    }
  };
  unlock.onclick = async () => {
    if (!pending || !canUse() || unlock.disabled) return;
    const current = revision;
    unlock.disabled = true;
    note.textContent = t('transferWait');
    try {
      const job = await unpackJob(pending, field.value);
      if(expectedOrder&&(!job.verifier||expectedOrder.ref!==job.ref||!!expectedOrder.color!==!!job.color||job.pages!==expectedOrder.pages||
        job.copies!==expectedOrder.copies||job.duplex!==(expectedOrder.sides==='double'))){
        job.pixels.fill(0);throw Error('settings');
      }
      if (current !== revision || !dialog.open || !canUse()) {
        job.pixels.fill(0);
        return;
      }
      if (job.verifier && admit) {
        prepared = job;
        pending = null;
        field.value = '';
        $('portableSecret').hidden = true;
        const {plan, price} = details(job);
        $('portableTitle').textContent = t(expectedOrder?.strict?'payCheck':'passUnpaid');
        $('portableNote').textContent = t(expectedOrder?.strict?'payReview':'passCheck');
        note.textContent = job.ref + ' · ' + plan + ' · ' + (expectedOrder?'₹'+expectedOrder.amount/100:price);
        $('passConfirm').hidden = false;
        confirm.focus();
        return;
      }
      apply(job);
      dialog.close();
    } catch {
      if (current === revision) {
        note.textContent = t('badPortable');
        field.focus();
        field.select();
      }
    } finally {
      unlock.disabled = false;
    }
  };
  confirm.onclick = async () => {
    if (!prepared || !admit || !canUse() || confirm.disabled) return;
    const current = revision;
    confirm.disabled = true;
    try {
      await admit(prepared,expectedOrder);
      if (current !== revision || !dialog.open) return;
      note.textContent = prepared.ref + ' · ' + t('passAdded');
      prepared.pixels.fill(0);
      prepared = null;
      $('passConfirm').hidden = true;
      $('portableNote').textContent = '';
    } catch (e) {
      if (current !== revision || !dialog.open) return;
      note.textContent = prepared.ref + ' · ' + t(['duplicatePass','full','occupied'].includes(e.message)
        ? e.message : 'passError');
      confirm.disabled = e.message === 'duplicatePass';
    }
  };
  window.addEventListener('pagehide', () => {
    if (dialog.open) dialog.close();
    reset();
  });
  const update = () => {
    open.disabled = !canUse();
    passButton.disabled = save.disabled = open.disabled || !read().pixels;
  };
  update.fromAgent=(blob,order)=>{
    if(!supported||!canUse()||dialog.open)throw Error('occupied');
    begin(new File([blob],order.ref+'.pnp'));
    expectedOrder=order;
    note.textContent=order.ref+' · ₹'+order.amount/100;
  };
  return update;
}
