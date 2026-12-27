// PNP1 carries grayscale A4 pages and settings only. It cannot authorize a payment or a print.
const pageSize = 1600 * 2264;
const maxBytes = 10 * pageSize + 128 * 1024;
const magic = new TextEncoder().encode('PNP1');
const hex = (bytes) => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
const reference = (iv) => 'PN-' + hex(iv.subarray(0, 4)).toUpperCase();

function checkPlan(pages, copies, duplex) {
  if (!Number.isInteger(pages) || pages < 1 || !Number.isInteger(copies) || copies < 1 ||
      copies > 3 || pages * copies > 10 || typeof duplex !== 'boolean') throw Error('settings');
}
function cipher(iv) {
  return { name: 'AES-GCM', iv, additionalData: magic, tagLength: 128 };
}
async function keyFor(bytes, usage) {
  try {
    return await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [usage]);
  } finally {
    bytes.fill(0);
  }
}

export async function packJob({ pages, copies, duplex, pixels }) {
  checkPlan(pages, copies, duplex);
  if (!(pixels instanceof Uint8Array) || pixels.length !== pages * pageSize) throw Error('pages');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const raw = crypto.getRandomValues(new Uint8Array(16));
  const code = hex(raw).toUpperCase().match(/.{8}/g).join('-');
  const key = await keyFor(raw, 'encrypt');
  const gzip = new Blob([pixels]).stream().pipeThrough(new CompressionStream('gzip'));
  const body = new Uint8Array(await new Blob([
    new Uint8Array([pages, copies, Number(duplex)]), await new Response(gzip).blob(),
  ]).arrayBuffer());
  try {
    const sealed = await crypto.subtle.encrypt(cipher(iv), key, body);
    const file = new Blob([magic, iv, sealed], { type: 'application/octet-stream' });
    if (file.size > maxBytes) throw Error('size');
    return { file, code, ref: reference(iv) };
  } finally {
    body.fill(0);
  }
}

export async function unpackJob(file, code) {
  if (!file || file.size < 36 || file.size > maxBytes) throw Error('file');
  const clean = code.replace(/[\s-]/g, '');
  if (!/^[a-f0-9]{32}$/i.test(clean)) throw Error('code');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!magic.every((n, i) => bytes[i] === n)) throw Error('file');
  const iv = bytes.slice(4, 16);
  const raw = Uint8Array.from(clean.match(/../g), pair => parseInt(pair, 16));
  const key = await keyFor(raw, 'decrypt');
  const body = new Uint8Array(await crypto.subtle.decrypt(cipher(iv), key, bytes.subarray(16)));
  let pixels;
  try {
    const [pages, copies, sides] = body;
    if (sides !== 0 && sides !== 1) throw Error('sides');
    checkPlan(pages, copies, Boolean(sides));
    pixels = new Uint8Array(pages * pageSize);
    let size = 0;
    const reader = new Blob([body.subarray(3)]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > pixels.length) {
        await reader.cancel();
        throw Error('size');
      }
      pixels.set(value, size);
      size += value.length;
    }
    if (size !== pixels.length) throw Error('pages');
    return { pages, copies, duplex: Boolean(sides), pixels, ref: reference(iv) };
  } catch (e) {
    pixels?.fill(0);
    throw e;
  } finally {
    body.fill(0);
  }
}
