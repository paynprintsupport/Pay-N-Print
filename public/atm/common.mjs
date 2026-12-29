const labels = {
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
