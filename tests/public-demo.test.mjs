import { pageLabels } from '../station/ui/page-tools.mjs';
import { inboxLabels } from '../station/ui/inbox.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { words } from '../src/text.js';
import { transferLabels } from '../station/ui/transfer.mjs';
import { paymentLabels, beforeQueue, paymentStep, snapshot, restore } from '../station/ui/payment-demo.mjs';
import { monitorLabels } from '../station/ui/monitor.mjs';
import { counterLabels } from '../station/ui/counter-labels.mjs';
import { releaseLabels } from '../station/ui/release-labels.mjs';
import { labels } from '../station/ui/labels.mjs';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const home = read('index.html'),
  page = read('station/ui/index.html'),
  app = read('station/ui/app.mjs');

test('calculator links to the public demo with a return link', () => {
  assert.match(home, /id="demoLink" href="\/demo"/);
  assert.match(page, /class="goHome" href="\/"/);
  const config = JSON.parse(read('vercel.json'));
  assert.ok(config.rewrites.some((r) => r.source === '/demo' && r.destination === '/demo/index.html'));
  assert.ok(
    config.headers[0].headers.some(
      (h) => h.key === 'Content-Security-Policy' && h.value.includes("connect-src 'self';"),
    ),
  );
});

test('both calculator and demo have English and Telugu copy', () => {
  for (const [, key] of home.matchAll(/data-t="([^"]+)"/g)) assert.ok(words[key]?.length === 2, key);
  const all = { ...pageLabels, ...labels, ...counterLabels, ...releaseLabels, ...monitorLabels, ...paymentLabels, ...transferLabels, ...inboxLabels };
  for (const [, key] of page.matchAll(/data-i="([^"]+)"/g)) {
    if (key === 'backHome' || key === 'duplexSample') assert.ok(app.includes(key + ':'));
    else assert.ok(all[key]?.length === 2, key);
  }
});

test('public demo has no device, order or payment connection', () => {
  assert.doesNotMatch(
    app + page + home + read('station/ui/page-tools.mjs') + read('station/ui/print-file.mjs') + read('src/main.js') + read('station/ui/inbox.mjs') + read('station/ui/transfer.mjs') + read('station/ui/portable.mjs') + read('station/ui/payment-demo.mjs'),
    /\/(?:device|counter|phone|api)\/|window\.print\(.*receipt|XMLHttpRequest|sendBeacon|paymentRequest|cloud\.js|razorpay/i,
  );
  assert.doesNotMatch(app, /window\.print|\bPOST\b|\bPUT\b|new WebSocket/);
  assert.equal(app.match(/\bfetch\(/g)?.length, 1);
  assert.match(app, /fetch\(asset\(fixture \? 'duplex.pdf' : 'test.pdf'\)\)/);
});

const ticket = { id: 'PN-TEST', pages: 3, copies: 2, duplex: true, state: 'waiting', started: 100, repeated: false };

test('the demo requires confirmation and a staff action for a single queue entry', () => {
  assert.equal(paymentStep(ticket, 'approve'), ticket);
  const confirmed = paymentStep(ticket, 'check');
  assert.equal(confirmed.state, 'confirmed');
  const duplicate = paymentStep(confirmed, 'check');
  assert.equal(duplicate.repeated, true);
  assert.equal(duplicate.state, 'confirmed');
  const queued = paymentStep(duplicate, 'approve');
  assert.equal(queued.state, 'queued');
  assert.equal(beforeQueue(queued), false);
  assert.equal(paymentStep(queued, 'check'), queued);
  assert.equal(paymentStep(queued, 'approve'), queued);
  assert.equal(snapshot(queued), null);
});

test('tab recovery retains limited settings and rejects stale or invalid states', () => {
  for (const order of [ticket, paymentStep(ticket, 'check')]) {
    const saved = snapshot({ ...order, file: 'private.pdf', pin: '234567', pdf: 'test' });
    assert.doesNotMatch(saved, /private|pdf|pin|234567/);
    assert.deepEqual(restore(saved, 105), order);
    assert.equal(restore(saved, ticket.started + 900000), null);
  }
  for (const bad of [{ copies: 7 }, { pages: 6 }, { state: 'queued' }, { repeated: true }, { started: 500 }])
    assert.equal(restore(JSON.stringify({ ...ticket, ...bad }), 120), null);
  assert.equal(restore('junk', 130), null);
});
