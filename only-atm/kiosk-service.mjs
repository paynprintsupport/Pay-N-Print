import { randomUUID } from 'node:crypto';
import { kioskLinks } from './core.mjs';

// Adapter contract: requireSuperAdmin must verify a server-side authenticated identity.
// createShopAndKiosk must atomically create both records and enforce unique IDs.
// renderQr must produce a PNG or SVG from the supplied URL.
export function createKioskService({store, auth, renderQr, origin}) {
  return {
    async provision({session, shopName, whatsappNumber, ratesPaise}) {
      const admin = await auth.requireSuperAdmin(session);
      if (!admin?.uid) throw new Error('Unauthorized');
      const name = typeof shopName === 'string' ? shopName.trim() : '';
      if (!name || name.length > 120) throw new Error('Invalid shop name');
      for (const mode of ['bw','colour']) {
        if (!Number.isSafeInteger(ratesPaise?.[mode]) || ratesPaise[mode] <= 0)
          throw new Error('Configure valid prices');
      }
      const shopId = randomUUID(), kioskId = randomUUID();
      const links = kioskLinks({origin,kioskId,whatsappNumber});
      const [webQr, whatsappQr] = await Promise.all([renderQr(links.web),renderQr(links.whatsapp)]);
      const createdAt = new Date().toISOString();
      const shop = {id:shopId,name,whatsappNumber,active:false,createdAt,createdBy:admin.uid};
      const kiosk = {id:kioskId,shopId,active:false,ratesPaise:{bw:ratesPaise.bw,colour:ratesPaise.colour},links,createdAt};
      await store.createShopAndKiosk({shop,kiosk});
      return {shop,kiosk,webQr,whatsappQr};
    },
    async setActive({session,kioskId,active}) {
      const admin = await auth.requireSuperAdmin(session);
      if (!admin?.uid || typeof active !== 'boolean') throw new Error('Invalid request');
      // Adapter must verify parent shop activation and agent readiness before enabling.
      return store.setKioskActive({kioskId,active,actor:admin.uid});
    },
    async resolvePublic(kioskId) {
      const record = await store.getKioskWithShop(kioskId);
      if (!record?.kiosk?.active || !record?.shop?.active) throw new Error('Kiosk unavailable');
      return {kioskId:record.kiosk.id,shopName:record.shop.name,ratesPaise:record.kiosk.ratesPaise,paperSize:'A4',maxPagesPerFile:50};
    }
  };
}
