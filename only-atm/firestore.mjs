import { createHash } from 'node:crypto';
import { KioskError } from './kiosk-service.mjs';

// One private document holds the shop and its first kiosk so a scan sees a consistent snapshot.
export function kioskStore(db) {
  const accounts = db.collection('onlyAtmAccounts');
  const requests = db.collection('onlyAtmProvisionRequests');

  async function getKioskWithShop(id) {
    return (await accounts.doc(id).get()).data();
  }

  async function change(id, update) {
    const ref = accounts.doc(id);
    return db.runTransaction(async tx => {
      const record = (await tx.get(ref)).data();
      if (!record) throw new KioskError(404, 'Shop account unavailable.');
      update(record);
      record.revision++;
      tx.set(ref, record);
      return record;
    });
  }

  return {
    getKioskWithShop,
    async createShopAndKiosk({ shop, kiosk, requestId, requestData }) {
      const key = createHash('sha256').update(JSON.stringify([shop.createdBy, requestId])).digest('hex');
      const request = requests.doc(key);
      return db.runTransaction(async tx => {
        const previous = (await tx.get(request)).data();
        if (previous) {
          if (previous.requestData !== requestData) throw new KioskError(409, 'The request was already used with other details.');
          return (await tx.get(accounts.doc(previous.kioskId))).data();
        }
        const record = { shop, kiosk, revision: 1 };
        tx.create(accounts.doc(kiosk.id), record);
        tx.create(request, { requestData, kioskId: kiosk.id });
        return record;
      });
    },
    async list(viewer, afterId) {
      const visible = viewer.admin ? accounts : accounts.where('shop.ownerEmail', '==', viewer.email);
      let query = visible.orderBy('__name__');
      if (afterId) query = query.startAfter(afterId);
      const { docs } = await query.limit(51).get();
      return { records: docs.slice(0, 50).map(doc => doc.data()), next: docs.length > 50 ? docs[49].id : null };
    },
    async updateSettings({ kioskId, revision, shopActive, kioskActive, ratesPaise, actor }) {
      return change(kioskId, record => {
        if (record.revision !== revision) throw new KioskError(409, 'Settings changed. Reload this shop and try again.');
        record.shop.active = shopActive;
        record.kiosk.active = kioskActive;
        record.kiosk.ratesPaise = ratesPaise;
        record.updatedBy = actor;
        record.updatedAt = new Date().toISOString();
      });
    },
    async setKioskActive({ kioskId, active, actor }) {
      return change(kioskId, record => {
        if (active && !record.shop.active) throw new KioskError(409, 'Activate the shop first.');
        record.kiosk.active = active;
        record.updatedBy = actor;
        record.updatedAt = new Date().toISOString();
      });
    }
  };
}
