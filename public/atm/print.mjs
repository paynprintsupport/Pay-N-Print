import { api, byId, node, status, t, translate } from './common.mjs';
let record, failed;
const format = value => value == null ? t('noColour') : new Intl.NumberFormat('en-IN', { style:'currency', currency:'INR' }).format(value / 100);
function render() {
  if (failed) { status(failed === 404 ? t('unavailable') : failed, true); return; }
  if (!record) return;
  byId('shopTitle').textContent = record.shopName;
  const details = byId('details');
  details.replaceChildren();
  for (const [key, value] of [['paper', record.paperSize], ['limit', record.maxPagesPerFile], ['bw', format(record.ratesPaise.bw)], ['colour', format(record.ratesPaise.colour)]]) {
    details.append(node('dt', t(key)), node('dd', value));
  }
  details.hidden = false;
  status(t('pending'));
}
translate(render);
try { record = await api('public', { params: { id: location.pathname.split('/').filter(Boolean).at(-1) } }); }
catch (err) { failed = err.status === 404 ? 404 : err.message; }
render();
