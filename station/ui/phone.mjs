import qrcode from './qrcode.mjs';
const $ = (id) => document.getElementById(id);
export const phoneLabels = {
  duplexSample: ['Try 3 pages · 2 copies · both sides', '3 పేజీల పరీక్ష · 2 కాపీలు · రెండు వైపులా'],

  phoneTest: ['Phone orders · Test', 'ఫోన్ ఆర్డర్లు · పరీక్ష'],
  showCode: ['Show QR', 'QR చూపండి'],
  connectPhone: ['Connect phone', 'ఫోన్ కలపండి'],
  showQR: ['Start sharing and show QR', 'షేరింగ్ ప్రారంభించి QR చూపండి'],
  sameWifi: [
    'Connect your phone and PC to the same private Wi-Fi. Select the PC’s address on that network.',
    'ఫోన్, కంప్యూటర్ ఒకే ప్రైవేట్ Wi-Fiకి కలపండి. ఆ నెట్‌వర్క్‌లో కంప్యూటర్ చిరునామా ఎంచుకోండి.',
  ],
  phonePrivacy: [
    'Local HTTP is unencrypted. Use a trusted test network and non-sensitive PDFs only.',
    'స్థానిక HTTPలో సమాచారం ఎన్‌క్రిప్ట్ కాదు. నమ్మకమైన టెస్ట్ నెట్‌వర్క్‌లో గోప్య సమాచారం లేని నమూనా PDFలు మాత్రమే వాడండి.',
  ],
  wifiConsent: [
    'I am using a private test network and sample documents.',
    'నేను ప్రైవేట్ టెస్ట్ నెట్‌వర్క్, నమూనా పత్రాలు వాడుతున్నాను.',
  ],
  network: ['PC network address', 'కంప్యూటర్ నెట్‌వర్క్ చిరునామా'],
  pickNetwork: ['Choose address', 'చిరునామా ఎంచుకోండి'],
  noNetwork: [
    'No private IPv4 address found. Connect to private Wi-Fi and reopen this window.',
    'ప్రైవేట్ IPv4 చిరునామా లేదు. ప్రైవేట్ Wi-Fiకి కలిపి ఈ విండో మళ్లీ తెరవండి.',
  ],
  fileConsent: [
    'I agree to send these test pages to the station over unencrypted Wi-Fi traffic.',
    'ఎన్‌క్రిప్షన్ లేని స్థానిక కనెక్షన్ ద్వారా ఈ నమూనా పేజీలను స్టేషన్‌కు పంపడానికి అంగీకరిస్తున్నాను.',
  ],
  scan: ['Scan with your phone camera', 'ఫోన్ కెమెరాతో స్కాన్ చేయండి'],
  scanText: [
    'Use the same private Wi-Fi. Scan once and open the link in your browser.',
    'అదే ప్రైవేట్ Wi-Fiలో ఉండి QR కోడ్ ఒక్కసారి స్కాన్ చేసి లింక్ తెరవండి.',
  ],
  connected: ['Phone connected', 'ఫోన్ కనెక్ట్ అయింది'],
  connectedText: [
    'Close this window to see the queue. Keep sharing on until pickup.',
    'క్యూ చూడటానికి ఈ విండో మూసివేయండి. డెలివరీ పూర్తయ్యే వరకు షేరింగ్ ఆన్‌లో ఉంచండి.',
  ],
  stopSharing: ['Stop sharing', 'షేరింగ్ ఆపండి'],
  stopConfirm: [
    'End phone access? An order already in the queue stays on this PC.',
    'ఫోన్ కనెక్షన్ ఆపాలా? ఇప్పటికే పంపిన ఆర్డర్ కంప్యూటర్‌లో ఉంటుంది.',
  ],
  left: ['Time left', 'మిగిలిన సమయం'],
  phoneUnavailable: [
    'Could not open phone access. Check the selected network and try again.',
    'ఫోన్ కనెక్షన్ ప్రారంభం కాలేదు. నెట్‌వర్క్ సరిచూసి మళ్లీ ప్రయత్నించండి.',
  ],
  pairExpired: [
    'This QR code is used or expired. Ask the operator for a new one.',
    'ఈ QR కోడ్ వాడారు లేదా గడువు ముగిసింది. కొత్త కోడ్ కోసం సిబ్బందిని అడగండి.',
  ],
  expiredQR: [
    'Sharing ended. Start again for a new QR code.',
    'షేరింగ్ ముగిసింది. కొత్త QR కోడ్ కోసం మళ్లీ ప్రారంభించండి.',
  ],
  lostPhone: [
    'Connection interrupted. Check the order on the PC before resending.',
    'కనెక్షన్ పోయింది. మళ్లీ పంపే ముందు కంప్యూటర్‌లో ఆర్డర్ చూడండి.',
  ],
  mobileNote: [
    'The PC will receive grayscale page images and your print settings.',
    'మీ ప్రింట్ వివరాలు, నలుపు తెలుపు పేజీల చిత్రాలు కంప్యూటర్‌కు వెళ్తాయి.',
  ],
  transfer: [
    'Sending the test pages… Keep this tab open.',
    'టెస్ట్ పేజీలు పంపుతున్నాం… ఈ ట్యాబ్ తెరిచి ఉంచండి.',
  ],
  fromPhone: ['Phone', 'ఫోన్'],
};
function paintQR(url) {
  const qr = qrcode(0, 'M');
  qr.addData(url, 'Byte');
  qr.make();
  const n = qr.getModuleCount(),
    block = 8;
  const c = $('qrCanvas');
  c.width = c.height = (n + 8) * block;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#071c36';
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      if (qr.isDark(i, j)) g.fillRect((j + 4) * block, (i + 4) * block, block, block);
}
export function phonePanel(secret, t, isTelugu) {
  let state = { mode: 'off' },
    expires = 0,
    busy = false,
    lastQR = '',
    error = '',
    checking = false,
    serial = 0;
  const modal = $('phoneDialog');
  async function control(type, headers = {}) {
    const r = await fetch('/counter/phone-' + type, {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      headers: { ...headers, 'X-PayNPrint-Key': secret },
    });
    const body = await r.json();
    if (!r.ok) throw Error(body.error);
    return body;
  }
  function refreshButton() {
    $('showQR').disabled = busy || !$('network').value || !$('testWifi').checked;
    $('barStop').disabled = $('stopPhone').disabled = busy;
  }
  function timing() {
    if (state.mode === 'off') return;
    const seconds = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
    const duration =
      String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
    const text = [state.address, state.order, t('left') + ' ' + duration].filter(Boolean).join('  ·  ');
    $('barDetails').textContent = $('timeLine').textContent = text;
    if (!seconds && state.mode === 'scan') $('qrCanvas').hidden = true;
  }
  function render() {
    const active = state.mode !== 'off',
      scanning = state.mode === 'scan';
    $('phoneBar').hidden = !active;
    $('phoneButton').hidden = false;
    $('networkSettings').hidden = active;
    $('shareDetails').hidden = !active;
    $('phoneCaption').textContent = t(active ? (scanning ? 'showCode' : 'connected') : 'connectPhone');
    $('wireError').textContent = error ? t(error) : '';
    if ($('network').options.length) $('network').options[0].textContent = t('pickNetwork');
    $('qrCanvas').hidden = !scanning;
    if (scanning) {
      const target = new URL(state.url);
      if (isTelugu()) target.searchParams.set('te', '');
      if (target.href !== lastQR) {
        lastQR = target.href;
        paintQR(lastQR);
      }
    } else {
      lastQR = '';
      $('qrCanvas').width = 1;
    }
    $('phoneState').textContent = $('barTitle').textContent = t(scanning ? 'scan' : 'connected');
    $('phoneInstructions').textContent = t(scanning ? 'scanText' : 'connectedText');
    refreshButton();
    timing();
  }
  function assign(info) {
    const old = state.mode;
    state = info;
    expires = Date.now() + 1000 * (info.remaining || 0);
    if (old !== 'off' && info.mode === 'off') {
      $('testWifi').checked = false;
      if (modal.open) {
        error = 'expiredQR';
        networks();
      }
    }
    render();
  }
  async function poll() {
    if (busy || checking) return;
    checking = true;
    const before = serial;
    try {
      const info = await control('state');
      if (before === serial && !busy) assign(info);
    } catch (e) {
      if (e.message !== 'occupied' && modal.open) {
        error = 'phoneUnavailable';
        render();
      }
    } finally {
      checking = false;
    }
  }
  async function networks() {
    try {
      const { networks } = await control('networks');
      $('network').replaceChildren(
        new Option(t('pickNetwork'), ''),
        ...networks.map((n) => new Option(n.Name + ' · ' + n.IP, n.IP)),
      );
      if (networks.length === 1) $('network').selectedIndex = 1;
      if (!networks.length) error = 'noNetwork';
    } catch (e) {
      error = e.message === 'occupied' ? 'occupied' : 'phoneUnavailable';
    }
    render();
  }
  async function change(start) {
    if (busy) return;
    if (!start && state.mode === 'connected' && !window.confirm(t('stopConfirm'))) return;
    busy = true;
    serial++;
    error = '';
    refreshButton();
    try {
      const result = await control(
        start ? 'start' : 'stop',
        start ? { 'X-PayNPrint-IP': $('network').value, 'X-PayNPrint-Consent': 'test-files' } : {},
      );
      if (!start) modal.close();
      assign(result);
    } catch (e) {
      error = e.message === 'occupied' ? 'occupied' : 'phoneUnavailable';
      if (!modal.open) modal.showModal();
    } finally {
      busy = false;
      render();
      await poll();
    }
  }
  $('phoneButton').onclick = async () => {
    error = '';
    $('testWifi').checked = false;
    render();
    modal.showModal();
    await poll();
    if (state.mode === 'off') await networks();
  };
  $('showQR').onclick = () => change(true);
  $('stopPhone').onclick = $('barStop').onclick = () => change(false);
  $('closePhone').onclick = () => modal.close();
  $('testWifi').onchange = $('network').onchange = refreshButton;
  render();
  poll();
  setInterval(() => {
    timing();
    if (state.mode !== 'off' || modal.open) poll();
  }, 1500);
  window.addEventListener('focus', poll);
  return render;
}
export async function pairPhone() {
  const claim = location.hash.slice(1);
  history.replaceState(null, '', location.pathname + location.search);
  if (!claim) {
    try {
      return sessionStorage.getItem('phone-session') || '';
    } catch {
      return '';
    }
  }
  if (!/^[a-f0-9]{64}$/.test(claim)) return '';
  const r = await fetch('/phone/pair', {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers: { 'X-PayNPrint-Key': claim },
  });
  if (!r.ok) throw Error((await r.json()).error);
  const { guest } = await r.json();
  try {
    sessionStorage.setItem('phone-session', guest);
  } catch {}
  return guest;
}
export async function phonePayload(pixels, headers) {
  headers['X-PayNPrint-Consent'] = 'test-files';
  if (typeof CompressionStream === 'function') {
    try {
      const compressed = await new Response(
        new Blob([pixels]).stream().pipeThrough(new CompressionStream('gzip')),
      ).arrayBuffer();
      if (compressed.byteLength < pixels.byteLength) {
        headers['X-PayNPrint-Encoding'] = 'gzip';
        return compressed;
      }
    } catch {}
  }
  return pixels;
}
