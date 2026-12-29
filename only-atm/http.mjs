import { createKioskService, KioskError } from './kiosk-service.mjs';
import { renderQr } from './qr.mjs';

const kioskId = value => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(value)) throw new KioskError(400, 'Invalid kiosk ID.');
  return value;
};

export function createHandler({ clientConfig, runtime }) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    try {
      const query = new URL(req.url, 'http://localhost').searchParams;
      const op = query.get('op');
      const methods = { config:'GET', public:'GET', list:'GET', codes:'GET', provision:'POST', settings:'POST' };
      if (!Object.hasOwn(methods, op)) throw new KioskError(404, 'Unknown operation.');
      if (req.method !== methods[op]) {
        res.setHeader('Allow', methods[op]);
        throw new KioskError(405, 'Method unavailable.');
      }
      let result;
      if (op === 'config') result = clientConfig();
      else {
        const { store, verify, origin, availability } = await runtime();
        const service = createKioskService({ store, origin, renderQr, auth: {
          requireSuperAdmin: viewer => viewer?.admin ? viewer : null
        } });
        if (op === 'public') {
          const id=kioskId(query.get('id'));
          result=await service.resolvePublic(id);
          if(availability)result.availability=await availability(id);
        }
        else {
          const header = req.headers.authorization ?? '';
          if (!header.startsWith('Bearer ') || !header.slice(7)) throw new KioskError(401, 'Sign in to continue.');
          const viewer = await verify(header.slice(7));
          if (op === 'list') {
            const after = query.get('after');
            result = { ...await store.list(viewer, after ? kioskId(after) : null), admin: viewer.admin };
          } else if (op === 'codes') result = await service.codes(kioskId(query.get('id')), viewer);
          else {
            if (!viewer.admin) throw new KioskError(403, 'Super admin access required.');
            if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new KioskError(415, 'Send JSON.');
            let body = req.body;
            if (typeof body === 'string') {
              try { body = JSON.parse(body); } catch { throw new KioskError(400, 'Invalid JSON.'); }
            }
            if (!body || typeof body !== 'object' || Array.isArray(body)) throw new KioskError(400, 'Invalid request.');
            if (op === 'provision') {
              if (!body.ownerEmail || typeof body.requestId !== 'string') throw new KioskError(400, 'Owner email and request ID are required.');
              result = await service.provision({ ...body, session: viewer });
            } else result = await service.settings({ ...body, kioskId: kioskId(body.kioskId), session: viewer });
          }
        }
      }
      res.end(JSON.stringify(result));
    } catch (error) {
      res.statusCode = error instanceof KioskError ? error.status : 503;
      res.end(JSON.stringify({ error: error instanceof KioskError ? error.message : 'Service temporarily unavailable. Please try again later.' }));
    }
  };
}
