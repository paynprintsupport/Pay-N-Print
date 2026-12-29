import { createHmac, createHash, randomBytes, timingSafeEqual } from 'node:crypto';
export const secret = () => randomBytes(32).toString('base64url');
export const digest = value => createHash('sha256').update(value).digest('hex');
export const equal = (a,b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function sign(claims, key) {
  const data = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return data + '.' + createHmac('sha256',key).update(data).digest('base64url');
}
export function verifyToken(value, key, type, now = Date.now()) {
  if (typeof value !== 'string' || value.length > 4000) throw Error('Invalid token');
  const [data, signature, extra] = value.split('.');
  if (!data || !signature || extra !== undefined || !equal(signature,createHmac('sha256',key).update(data).digest('base64url'))) throw Error('Invalid token');
  const claims = JSON.parse(Buffer.from(data,'base64url').toString());
  if (claims.type !== type || !Number.isSafeInteger(claims.exp) || claims.exp < now) throw Error('Expired or invalid token');
  return claims;
}
