// In-process Firestore double for the data operations exercised by the kiosk API.
import { kioskStore } from '../firestore.mjs';
import { createHandler } from '../http.mjs';
import { KioskError } from '../kiosk-service.mjs';

import { database } from './db-fixture.mjs';
export { database } from './db-fixture.mjs';
export function fixture() {
  const store = kioskStore(database());
  const identities = {
    admin: { uid:'test-admin', admin:true, email:'admin@example.test' },
    owner: { uid:'test-owner', admin:false, email:'owner@example.test' },
    other: { uid:'test-other', admin:false, email:'other@example.test' }
  };
  return createHandler({ clientConfig: () => ({}), runtime: async () => ({
    origin:'https://kiosk.example.test', store,
    verify: async token => {
      if (!Object.hasOwn(identities, token)) throw new KioskError(401, 'Sign in again.');
      return identities[token];
    }
  }) });
}
export function call(handler, op, { token = 'admin', body, id, after, method } = {}) {
  const url = new URL('https://example.test/api/atm');
  url.search = new URLSearchParams({ op, ...(id && { id }), ...(after && { after }) });
  const req = { url:url.href, method: method ?? (body ? 'POST' : 'GET'), headers:{ 'content-type':'application/json', ...(token && { authorization:'Bearer ' + token }) }, body };
  return new Promise((resolve,reject) => {
    const res = { statusCode:200, setHeader() {}, end(raw) { resolve({ status:this.statusCode, data:JSON.parse(raw) }); } };
    handler(req,res).catch(reject);
  });
}
