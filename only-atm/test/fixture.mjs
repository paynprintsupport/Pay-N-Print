// In-process Firestore double for the data operations exercised by the kiosk API.
import { kioskStore } from '../firestore.mjs';
import { createHandler } from '../http.mjs';
import { KioskError } from '../kiosk-service.mjs';

export function database() {
  const records = new Map();
  let lastTransaction = Promise.resolve();
  function collection(name) {
    const query = (email, after) => ({
      orderBy: () => query(email, after),
      startAfter: id => query(email, id),
      limit: n => ({ get: async () => ({
        docs: [...records.entries()].filter(([key, data]) =>
          key.startsWith(name + '/') && (!email || data.shop.ownerEmail === email) && (!after || data.kiosk.id > after)
        ).sort(([a], [b]) => a < b ? -1 : 1).slice(0,n).map(([key, value]) => ({
          id:key.split('/')[1], data:() => structuredClone(value)
        }))
      }) })
    });
    return {
      ...query(), where: (_field, _op, email) => query(email),
      doc: id => ({ key: name + '/' + id, get: async () => ({ data: () => structuredClone(records.get(name + '/' + id)) }) })
    };
  }
  return { collection, runTransaction(fn) {
    const job = lastTransaction.then(async () => {
      const writes = [];
      const result = await fn({ get: ref => ref.get(), set:(ref, obj) => writes.push([ref.key,obj]),
        create:(ref, obj) => { if (records.has(ref.key)) throw Error('Duplicate'); writes.push([ref.key,obj]); } });
      for (const [key, value] of writes) records.set(key, structuredClone(value));
      return result;
    });
    lastTransaction = job.catch(() => {});
    return job;
  } };
}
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
