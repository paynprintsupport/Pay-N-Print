import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { words } from '../src/text.js';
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
  const all = { ...labels, ...counterLabels, ...releaseLabels, ...monitorLabels };
  for (const [, key] of page.matchAll(/data-i="([^"]+)"/g)) {
    if (key === 'backHome' || key === 'duplexSample') assert.ok(app.includes(key + ':'));
    else assert.ok(all[key]?.length === 2, key);
  }
});

test('public demo has no device, order or payment connection', () => {
  assert.doesNotMatch(
    app + page + home + read('src/main.js'),
    /\/(?:device|counter|phone|api)\/|window\.print\(.*receipt|XMLHttpRequest|sendBeacon|paymentRequest|cloud\.js|razorpay/i,
  );
  assert.doesNotMatch(app, /window\.print|\bPOST\b|\bPUT\b|new WebSocket/);
  assert.equal(app.match(/\bfetch\(/g)?.length, 1);
  assert.match(app, /fetch\(asset\(fixture \? 'duplex.pdf' : 'test.pdf'\)\)/);
});
