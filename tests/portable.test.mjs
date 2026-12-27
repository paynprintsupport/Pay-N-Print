import test from 'node:test';
import assert from 'node:assert/strict';
import { packJob, unpackJob } from '../station/ui/portable.mjs';
import { lineQuote } from '../src/pricing.mjs';

const page = 1600 * 2264;
const pixels = new Uint8Array(3 * page);
pixels.fill(127, page, 2 * page);
pixels.fill(255, 2 * page);
const job = { pages: 3, copies: 2, duplex: true, pixels };

test('portable A4 job preserves pages and settings, never a payment, printer or filename', async () => {
  const { file, code, ref } = await packJob({ ...job, fileName: 'private.pdf', payment: 'paid', printer: 'queue' });
  const copy = await unpackJob(file, code.replaceAll('-', ' ').toLowerCase());
  assert.deepEqual(copy, { ...job, ref });
  const q = lineQuote(copy.pages, copy.copies, 'A4', 'double');
  assert.equal(q.amount, 1200);
  assert.equal(q.sheets, 4);
  assert.ok(file.size < 30000);
  const second = await packJob(job);
  assert.notEqual(code, second.code);
  await assert.rejects(unpackJob(file, second.code));
});

test('wrong codes, damaged headers, changed ciphertext and truncated input fail', async () => {
  const { file, code } = await packJob(job);
  await assert.rejects(unpackJob(file, '000000'));
  const bytes = new Uint8Array(await file.arrayBuffer());
  for (const index of [0, 4, 16, bytes.length - 1]) {
    const bad = bytes.slice();
    bad[index] ^= 1;
    await assert.rejects(unpackJob(new Blob([bad]), code));
  }
  await assert.rejects(unpackJob(file.slice(0, -1), code));
  await assert.rejects(unpackJob({ size: 40000000 }, code), /file/);
});

test('copies, page count and grayscale lengths must fit the station limits', async () => {
  for (const change of [{ copies: 0 }, { copies: 4 }, { pages: 6 }, { pages: 1.5 },
    { pages: 2 }, { duplex: 1 }, { pixels: new Uint8Array(2) }]) {
    await assert.rejects(packJob({ ...job, ...change }));
  }
  const limit = { pages: 10, copies: 1, duplex: false, pixels: new Uint8Array(10 * page) };
  const { file, code } = await packJob(limit);
  assert.deepEqual((await unpackJob(file, code)).pixels, limit.pixels);
});

test('rejects inconsistent declared size even when the container is readable', async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 128 }, true, ['encrypt']);
  const code = Buffer.from(await crypto.subtle.exportKey('raw', key)).toString('hex');
  const header = new TextEncoder().encode('PNP1');
  const gzip = new Blob([pixels]).stream().pipeThrough(new CompressionStream('gzip'));
  const data = await new Response(gzip).blob();
  for (const plan of [[1,1,0],[4,1,0],[3,1,2],[3,4,1]]) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = await new Blob([new Uint8Array(plan), data]).arrayBuffer();
    const box = await crypto.subtle.encrypt({ name:'AES-GCM', additionalData:header, iv }, key, body);
    await assert.rejects(unpackJob(new Blob([header, iv, box]), code));
  }
});

test('pickup pass is opt-in, binds a private collection code to one reference and preserves settings', async () => {
  const result = await packJob(job, true);
  assert.match(result.pin, /^[0-9]{6}$/);
  assert.match(result.ref, /^PN-[A-F0-9]{12}$/);
  const restored = await unpackJob(result.file, result.code);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('PNP2/'+result.ref+'/'+result.pin));
  assert.deepEqual(restored, {...job,ref:result.ref,verifier:Buffer.from(digest).toString('hex')});
  const old = await packJob(job);
  assert.equal(old.pin,undefined);
  const modified = new Uint8Array(await result.file.arrayBuffer());
  modified[3] = 49;
  await assert.rejects(unpackJob(new Blob([modified]),result.code));
  await assert.rejects(unpackJob(result.file,result.pin));
  await assert.rejects(unpackJob(result.file,old.code));
});
