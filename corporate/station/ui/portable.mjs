// PNP1 carries grayscale A4 pages and settings only. It cannot authorize a payment or a print.
const pageSize = 1600 * 2264;
const maxBytes = 10 * pageSize + 128 * 1024;
const text = new TextEncoder();
const legacy = text.encode('PNP1');
const pass = text.encode('PNP2');
const rgbPass = text.encode('PNP3');
const rgbFile = text.encode('PNP4');
const maxRGB = 6 * 3 * pageSize + 128 * 1024;
const hex = (bytes) => Array.from(bytes, n => n.toString(16).padStart(2, '0')).join('');
const reference = (iv) => 'PN-' + hex(iv.subarray(0, 4)).toUpperCase();

function checkPlan(pages, copies, duplex) {
  if (!Number.isInteger(pages) || pages < 1 || !Number.isInteger(copies) || copies < 1 ||
      copies > 3 || pages * copies > 10 || typeof duplex !== 'boolean') throw Error('settings');
}
function cipher(iv, magic) {
  return { name: 'AES-GCM', iv, additionalData: magic, tagLength: 128 };
}
async function keyFor(bytes, usage) {
  try {
    return await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, [usage]);
  } finally {
    bytes.fill(0);
  }
}

// A counter pass only adds a collection check. Never accept a price or payment flag.
function freshPin() {
  let n;
  do n = crypto.getRandomValues(new Uint32Array(1))[0]; while (n >= 4294000000);
  return String(n % 1000000).padStart(6, '0');
}
const passRef = iv => 'PN-' + hex(iv.subarray(0, 6)).toUpperCase();
export async function packJob({ pages, copies, duplex, pixels, color=false }, withPass = false) {
  checkPlan(pages, copies, duplex);
  if(typeof color!=='boolean'||(color&&pages>6))throw Error('settings');
  if (!(pixels instanceof Uint8Array) || pixels.length !== pages * pageSize * (color?3:1)) throw Error('pages');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const magic = color ? (withPass?rgbPass:rgbFile) : (withPass ? pass : legacy);
  const ref = withPass ? passRef(iv) : reference(iv);
  const pin = withPass ? freshPin() : '';
  const verifier = withPass ? await crypto.subtle.digest('SHA-256', text.encode((color?'PNP3/':'PNP2/') + ref + '/' + pin)) : new Uint8Array();
  const raw = crypto.getRandomValues(new Uint8Array(16));
  const code = hex(raw).toUpperCase().match(/.{8}/g).join('-');
  const key = await keyFor(raw, 'encrypt');
  const gzip = new Blob([pixels]).stream().pipeThrough(new CompressionStream('gzip'));
  const body = new Uint8Array(await new Blob([
    new Uint8Array([pages, copies, Number(duplex)]), verifier, await new Response(gzip).blob(),
  ]).arrayBuffer());
  try {
    const sealed = await crypto.subtle.encrypt(cipher(iv, magic), key, body);
    const file = new Blob([magic, iv, sealed], { type: 'application/octet-stream' });
    if (file.size > (color?maxRGB:maxBytes)) throw Error('size');
    return withPass ? { file, code, ref, pin } : { file, code, ref };
  } finally {
    body.fill(0);
  }
}

export async function unpackJob(file, code) {
  if (!file || file.size < 36 || file.size > maxRGB || typeof file.arrayBuffer !== 'function') throw Error('file');
  const clean = code.replace(/[\s-]/g, '');
  if (!/^[a-f0-9]{32}$/i.test(clean)) throw Error('code');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const magic = [legacy,pass,rgbPass,rgbFile].find(m=>bytes[3]===m[3]);
  const color=magic===rgbPass||magic===rgbFile;
  const withPass=magic===pass||magic===rgbPass;
  if(!magic||(!color&&file.size>maxBytes))throw Error('file');
  if (!magic.every((n, i) => bytes[i] === n)) throw Error('file');
  const iv = bytes.slice(4, 16);
  const raw = Uint8Array.from(clean.match(/../g), pair => parseInt(pair, 16));
  const key = await keyFor(raw, 'decrypt');
  const body = new Uint8Array(await crypto.subtle.decrypt(cipher(iv, magic), key, bytes.subarray(16)));
  let pixels;
  try {
    const [pages, copies, sides] = body;
    if (sides !== 0 && sides !== 1) throw Error('sides');
    checkPlan(pages, copies, Boolean(sides));
    if(color&&pages>6)throw Error('settings');
    const info = withPass
      ? { ref: passRef(iv), verifier: hex(body.subarray(3, 35)) }
      : { ref: reference(iv) };
    pixels = new Uint8Array(pages * pageSize * (color?3:1));
    let size = 0;
    const reader = new Blob([body.subarray(withPass ? 35 : 3)]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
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
    return { pages, copies, duplex: Boolean(sides), pixels, ...info, ...(color?{color:true}:{}) };
  } catch (e) {
    pixels?.fill(0);
    throw e;
  } finally {
    body.fill(0);
  }
}
