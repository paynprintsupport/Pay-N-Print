// Minimal transaction-aware Firestore test double; independent of QR rendering.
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
