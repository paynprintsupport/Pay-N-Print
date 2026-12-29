import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, call } from './fixture.mjs';
import { quote } from '../core.mjs';

const account = () => ({
  requestId:randomUUID(), shopName:'Mahesh Xerox', whatsappNumber:'+919000000000',
  ownerEmail:'Owner@Example.Test', ratesPaise:{ bw:200, colour:null }
});
const activate = record => ({ kioskId:record.kiosk.id, revision:record.revision, ratesPaise:{ bw:250, colour:1200 }, shopActive:true, kioskActive:true });

test('admin provisioning binds verified-owner email and generates both PNGs for a stable kiosk ID', async () => {
  const handler = fixture();
  const { data, status } = await call(handler,'provision',{ body:account() });
  assert.equal(status,200);
  assert.equal(data.shop.ownerEmail,'owner@example.test');
  assert.equal(data.shop.id,data.kiosk.shopId);
  assert.notEqual(data.shop.id,data.kiosk.id);
  assert.equal(data.kiosk.links.web,'https://kiosk.example.test/print/' + data.kiosk.id);
  const wa = new URL(data.kiosk.links.whatsapp);
  assert.equal(wa.pathname,'/919000000000');
  assert.ok(wa.searchParams.get('text').includes(data.kiosk.links.web));
  for (const png of [data.webQr,data.whatsappQr]) assert.match(png,/^data:image\/png;base64,iVBOR/);
  assert.notEqual(data.webQr,data.whatsappQr);
});
test('concurrent retried requests create one account, mismatched reuse is rejected', async () => {
  const handler = fixture(), body = account();
  const [a,b] = await Promise.all([call(handler,'provision',{ body }), call(handler,'provision',{ body })]);
  assert.equal(a.status,200);
  assert.equal(b.status,200);
  assert.equal(a.data.kiosk.id,b.data.kiosk.id);
  assert.equal((await call(handler,'list')).data.records.length,1);
  assert.equal((await call(handler,'provision',{ body:{ ...body, shopName:'Another Shop' } })).status,409);
});
test('owner sees assigned shops only and cannot create accounts or alter rates', async () => {
  const h = fixture(), body = account(), created = (await call(h,'provision',{ body })).data;
  assert.equal((await call(h,'list',{ token:null })).status,401);
  assert.equal((await call(h,'list',{ token:'owner' })).data.records.length,1);
  assert.equal((await call(h,'list',{ token:'other' })).data.records.length,0);
  assert.equal((await call(h,'codes',{ token:'other', id:created.kiosk.id })).status,404);
  assert.equal((await call(h,'codes',{ token:'owner', id:created.kiosk.id })).status,200);
  assert.equal((await call(h,'provision',{ token:'owner', body })).status,403);
  assert.equal((await call(h,'settings',{ token:'owner', body:{ ...activate(created), session:{ admin:true } } })).status,403);
});
test('activation, rate edits, stale writes and independent suspensions preserve printed QR stickers', async () => {
  const h = fixture(), original = (await call(h,'provision',{ body:account() })).data;
  const id = original.kiosk.id, read = () => call(h,'public',{ id, token:null });
  assert.equal((await read()).status,404);
  const first = activate(original);
  let updated = await call(h,'settings',{ body:first });
  assert.equal(updated.status,200);
  assert.deepEqual((await read()).data, { kioskId:id, shopName:'Mahesh Xerox', ratesPaise:first.ratesPaise, paperSize:'A4', maxPagesPerFile:50 });
  assert.equal((await call(h,'settings',{ body:first })).status,409);
  for (const [shopActive,kioskActive] of [[false,true],[true,false],[true,true]]) {
    updated = await call(h,'settings',{ body:{ ...first, revision:updated.data.revision, shopActive,kioskActive } });
    assert.equal(updated.status,200);
    assert.equal((await read()).status, shopActive && kioskActive ? 200 : 404);
  }
  const latest = (await call(h,'codes',{ id })).data;
  assert.deepEqual([latest.webQr,latest.whatsappQr],[original.webQr,original.whatsappQr]);
});
test('invalid settings never persist, blank colour price leaves colour unavailable', async () => {
  const h = fixture(), body = account();
  for (const input of [{ ownerEmail:'bad' },{ whatsappNumber:'0123' },{ ratesPaise:{ bw:-1, colour:null } },{ requestId:'invalid' }]) {
    assert.equal((await call(h,'provision',{ body:{ ...body,...input } })).status,400);
  }
  assert.equal((await call(h,'list')).data.records.length,0);
  assert.equal(quote([{ pages:50, copies:1, mode:'bw' }], body.ratesPaise).amountPaise,10000);
  assert.throws(() => quote([{ pages:51, copies:1, mode:'bw' }],body.ratesPaise));
  assert.throws(() => quote([{ pages:1, copies:1, mode:'colour' }],body.ratesPaise));
});
