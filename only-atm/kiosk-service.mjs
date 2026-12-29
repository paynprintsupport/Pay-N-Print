import { randomUUID } from 'node:crypto';
import { kioskLinks, MAX_PAGES_PER_FILE, PAPER_SIZE } from './core.mjs';

export class KioskError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validRates(rates) {
  const positive = n => Number.isSafeInteger(n) && n > 0;
  if (!positive(rates?.bw) || (rates.colour !== null && !positive(rates.colour))) {
    throw new KioskError(400, 'Enter a positive price to two decimal places.');
  }
  return { bw: rates.bw, colour: rates.colour };
}

export function createKioskService({ store, auth, renderQr, origin }) {
  async function requireAdmin(session) {
    const admin = await auth.requireSuperAdmin(session);
    if (!admin?.uid) throw new KioskError(403, 'Super admin access required.');
    return admin.uid;
  }

  async function addCodes(record) {
    const { web, whatsapp } = record.kiosk.links;
    const [webQr, whatsappQr] = await Promise.all([renderQr(web), renderQr(whatsapp)]);
    return { ...record, webQr, whatsappQr };
  }

  return {
    async provision({ session, shopName, whatsappNumber, ratesPaise, ownerEmail, requestId }) {
      const actor = await requireAdmin(session);
      const name = typeof shopName === 'string' ? shopName.trim() : '';
      const phone = typeof whatsappNumber === 'string' ? whatsappNumber.replace(/^\+/, '') : '';
      const email = typeof ownerEmail === 'string' ? ownerEmail.trim().toLowerCase() : '';
      if (!name || name.length > 120) throw new KioskError(400, 'Enter a shop name.');
      if (!/^[1-9][0-9]{7,14}$/.test(phone)) throw new KioskError(400, 'Include the WhatsApp country code.');
      if (ownerEmail !== undefined && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) {
        throw new KioskError(400, 'Enter a valid shop owner email.');
      }
      if (requestId !== undefined && !/^[a-z0-9-]{16,80}$/i.test(requestId)) {
        throw new KioskError(400, 'Invalid request ID.');
      }
      const rates = validRates(ratesPaise);
      const shopId = randomUUID();
      const kioskId = randomUUID();
      const links = kioskLinks({ origin, kioskId, whatsappNumber: phone });
      const createdAt = new Date().toISOString();
      const shop = { id: shopId, name, ownerEmail: email, whatsappNumber: phone, active: false, createdAt, createdBy: actor };
      const kiosk = { id: kioskId, shopId, links, ratesPaise: rates, active: false, createdAt };
      const saved = await store.createShopAndKiosk({
        shop, kiosk, requestId: requestId ?? randomUUID(),
        requestData: JSON.stringify([name, phone, email, rates.bw, rates.colour])
      });
      return addCodes(saved ?? { shop, kiosk });
    },

    async settings({ session, kioskId, revision, shopActive, kioskActive, ratesPaise }) {
      const actor = await requireAdmin(session);
      if (!Number.isSafeInteger(revision) || revision < 1 ||
          typeof shopActive !== 'boolean' || typeof kioskActive !== 'boolean') {
        throw new KioskError(400, 'Invalid settings.');
      }
      return store.updateSettings({ kioskId, revision, shopActive, kioskActive, ratesPaise: validRates(ratesPaise), actor });
    },

    async setActive({ session, kioskId, active }) {
      const actor = await requireAdmin(session);
      if (typeof active !== 'boolean') throw new KioskError(400, 'Invalid kiosk status.');
      return store.setKioskActive({ kioskId, active, actor });
    },

    async codes(kioskId, viewer) {
      const record = await store.getKioskWithShop(kioskId);
      if (!record || (!viewer.admin && record.shop.ownerEmail !== viewer.email)) {
        throw new KioskError(404, 'Shop account unavailable.');
      }
      return addCodes(record);
    },

    async resolvePublic(kioskId) {
      const record = await store.getKioskWithShop(kioskId);
      if (!record?.kiosk.active || !record.shop.active) throw new KioskError(404, 'Kiosk unavailable.');
      return { kioskId, shopName: record.shop.name, ratesPaise: record.kiosk.ratesPaise, paperSize: PAPER_SIZE, maxPagesPerFile: MAX_PAGES_PER_FILE };
    }
  };
}
