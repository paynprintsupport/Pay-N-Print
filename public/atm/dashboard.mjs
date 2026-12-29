import { api, byId, node, status, t, translate } from './common.mjs';
import { connect } from './auth.mjs';

let user, admin = false, accounts = [], next, selected, selection = 0, viewerVersion = 0, busy = false;
const settings = byId('settings'), shopForm = byId('shopForm');

function renderList() {
  const list = byId('shopList');
  list.replaceChildren();
  if (!accounts.length) list.append(node('p', t('empty')));
  for (const { shop, kiosk } of accounts) {
    const row = node('button');
    row.className = 'shopRow';
    row.setAttribute('aria-current', String(selected?.kiosk.id === kiosk.id));
    row.append(node('strong', shop.name), node('span', t(shop.active && kiosk.active ? 'active' : 'paused')));
    row.onclick = () => run(() => openShop(kiosk.id));
    list.append(row);
  }
  byId('more').hidden = !next;
  byId('new').hidden = !admin;
}

function renderDetail(resetInputs = true) {
  byId('detail').hidden = !selected;
  if (!selected) return;
  const { shop, kiosk } = selected;
  byId('shopTitle').textContent = shop.name;
  byId('identity').textContent = 'Kiosk ID · ' + kiosk.id;
  const grid = byId('qrGrid');
  grid.replaceChildren();
  for (const [kind, src] of [['web', selected.webQr], ['whatsapp', selected.whatsappQr]]) {
    const card = node('article'), img = node('img'), open = node('a', t('open')), download = node('a', t('download'));
    card.className = 'qr';
    img.src = src;
    img.alt = shop.name + ' · ' + t(kind) + ' QR';
    open.href = kiosk.links[kind];
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    download.href = src;
    download.download = kiosk.id + '-' + kind + '.png';
    download.className = 'download';
    card.append(node('h3', t(kind)), img, open, download);
    grid.append(card);
  }
  settings.hidden = !admin;
  if (resetInputs) {
    settings.elements.bw.value = (kiosk.ratesPaise.bw / 100).toFixed(2);
    settings.elements.colour.value = kiosk.ratesPaise.colour === null ? '' : (kiosk.ratesPaise.colour / 100).toFixed(2);
    settings.elements.shopActive.checked = shop.active;
    settings.elements.kioskActive.checked = kiosk.active;
  }
}
async function openShop(id) {
  const request = ++selection;
  const record = await api('codes', { user, params:{ id } });
  if (request !== selection) return;
  showRecord(record);
}
function showRecord(record) {
  selected = record;
  byId('create').hidden = true;
  renderList();
  renderDetail();
}
async function loadList(append = false) {
  const current = viewerVersion;
  const result = await api('list', { user, params: append && next ? { after: next } : undefined });
  if (current !== viewerVersion) return;
  accounts = append ? accounts.concat(result.records) : result.records;
  next = result.next;
  admin = result.admin;
  renderList();
  byId('workspace').hidden = false;
}
async function run(action) {
  if (busy) return;
  busy = true;
  status(t('loading'));
  let message = '';
  try { message = await action() || ''; }
  catch (err) { status(err.status === 401 ? t('reauthenticate') : err.message, true); return; }
  finally { busy = false; }
  status(message);
}
function rates(form) {
  const paise = field => Math.round(Number(form.elements[field].value) * 100);
  return { bw: paise('bw'), colour: form.elements.colour.value === '' ? null : paise('colour') };
}
byId('new').onclick = () => {
  if (busy) return;
  ++selection;
  selected = undefined;
  renderDetail();
  renderList();
  byId('create').hidden = false;
  shopForm.elements.shopName.focus();
};
byId('close').onclick = () => { byId('create').hidden = true; };
byId('print').onclick = () => window.print();
byId('more').onclick = () => run(() => loadList(true));
shopForm.onsubmit = event => {
  event.preventDefault();
  run(async () => {
    const values = new FormData(shopForm);
    const details = { shopName: values.get('shopName'), ownerEmail: values.get('ownerEmail'), whatsappNumber: values.get('whatsappNumber'), ratesPaise: rates(shopForm) };
    const cacheKey = 'atm-provision-' + user.uid;
    const payload = JSON.stringify(details);
    const previous = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
    const requestId = previous?.payload === payload ? previous.id : crypto.randomUUID();
    sessionStorage.setItem(cacheKey, JSON.stringify({ payload, id: requestId }));
    const record = await api('provision', { user, body:{ ...details, requestId } });
    await loadList();
    showRecord(record);
    shopForm.reset();
    sessionStorage.removeItem(cacheKey);
    return t('created');
  });
};
settings.onsubmit = event => {
  event.preventDefault();
  run(async () => {
    try {
      const record = await api('settings', { user, body: {
        kioskId:selected.kiosk.id, revision:selected.revision, ratesPaise:rates(settings),
        shopActive:settings.elements.shopActive.checked, kioskActive:settings.elements.kioskActive.checked
      } });
      selected = { ...selected, ...record };
      const existing = accounts.findIndex(item => item.kiosk.id === record.kiosk.id);
      if (existing !== -1) accounts[existing] = record;
      renderList();
      renderDetail();
      return t('saved');
    } catch (err) {
      if (err.status === 409) await openShop(selected.kiosk.id);
      throw err;
    }
  });
};
translate(() => { renderList(); renderDetail(false); });
byId('login').disabled = true;
try {
  const auth = await connect(async current => {
    viewerVersion++;
    selection++;
    if (user) sessionStorage.removeItem('atm-provision-' + user.uid);
    user = current;
    selected = undefined;
    accounts = [];
    next = null;
    admin = false;
    byId('workspace').hidden = true;
    byId('create').hidden = true;
    byId('signin').hidden = !!user;
    byId('logout').hidden = !user;
    byId('login').disabled = false;
    renderDetail();
    if (user) {
      try { await loadList(); status(''); } catch (err) { status(err.message, true); }
    } else status('');
  });
  byId('login').onclick = () => auth.login().catch(err => status(err.message, true));
  byId('logout').onclick = () => { if (!busy) auth.logout().catch(err => status(err.message, true)); };
} catch (err) { status(err.message, true); }
