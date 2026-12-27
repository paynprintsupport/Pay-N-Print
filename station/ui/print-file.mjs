// Page numbers are 1-based. Keep the order entered by the customer.
const integer = (n, max) => Number.isInteger(n) && n > 0 && n <= max;
export function parseRange(value, total, copies) {
  if (!integer(total, 1000) || !integer(copies, 3) || typeof value !== 'string' || value.length > 100)
    throw Error('rangeInvalid');
  const text = value.trim().replace(/[౦-౯]/g, n => String(n.charCodeAt(0) - 0xc66));
  const pages = new Set();
  for (const part of (text || '1-' + total).split(',')) {
    const pair = /^([1-9]\d{0,3})(?:\s*[-–]\s*([1-9]\d{0,3}))?$/.exec(part.trim());
    if (!pair) throw Error('rangeInvalid');
    const a = Number(pair[1]), b = Number(pair[2] ?? a);
    if (a > b || b > total) throw Error('rangeInvalid');
    if ((b - a + 1) * copies > 10) throw Error('rangeLong');
    for (let n = a; n <= b; n++) {
      if (pages.has(n)) throw Error('rangeRepeat');
      pages.add(n);
      if (pages.size * copies > 10) throw Error('rangeLong');
    }
  }
  return [...pages];
}

// Each copy starts on a fresh sheet. A blank back is needed only between odd duplex sets.
export function sequence(pages, copies, duplex) {
  if (!integer(pages, 10) || !integer(copies, 3) || pages * copies > 10 || typeof duplex !== 'boolean')
    throw Error('invalidJob');
  const order = [];
  for (let copy = 0; copy < copies; copy++) {
    if (copy && duplex && pages % 2) order.push(null);
    for (let i = 0; i < pages; i++) order.push(i);
  }
  return order;
}

// Image-only PDF. No original bytes, filenames, attachments, form fields or actions.
// Object IDs 1-3 are the catalog, tree and shared drawing command. Then images and pages.
export async function printFile({ pages, copies, duplex, pixels, color=false }) {
  const order = sequence(pages, copies, duplex);
  if(typeof color!=='boolean'||(color&&pages>6))throw Error('invalidJob');
  const size = 1600 * 2264 * (color?3:1);
  if (!(pixels instanceof Uint8Array) || pixels.byteLength !== size * pages) throw Error('invalidJob');
  const bytes = [], offsets = [0], encoder = new TextEncoder();
  let length = 0;
  function write(part) {
    if (typeof part === 'string') part = encoder.encode(part);
    bytes.push(part);
    length += part.byteLength;
  }
  function object(content, stream) {
    const id = offsets.length;
    offsets.push(length);
    write(id + ' 0 obj\n<< ' + content);
    if (stream) {
      write(' /Length ' + stream.byteLength + ' >>\nstream\n');
      write(stream);
      write('\nendstream');
    } else write(' >>');
    write('\nendobj\n');
  }
  write('%PDF-1.7\n%âãÏÓ\n');
  const mode = duplex ? 'DuplexFlipLongEdge' : 'Simplex';
  object('/Type /Catalog /Pages 2 0 R /ViewerPreferences << /Duplex /' + mode + ' /PrintScaling /None >>');
  const refs = order.map((_, i) => (4 + pages + i) + ' 0 R');
  object('/Type /Pages /Count ' + order.length + ' /Kids [' + refs.join(' ') + '] /MediaBox [0 0 595.28 841.89]');
  object('', encoder.encode('q 595.28 0 0 841.89 0 0 cm /Sheet Do Q\n'));
  for (let i = 0; i < pages; i++) {
    const raw = new Blob([pixels.subarray(i * size, (i + 1) * size)]);
    const data = await new Response(raw.stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
    object('/Type /XObject /Subtype /Image /Width 1600 /Height 2264 /ColorSpace /' + (color?'DeviceRGB':'DeviceGray') + ' /BitsPerComponent 8 /Filter /FlateDecode', data);
  }
  for (const i of order) {
    const body = i === null ? '<< >>' : '<< /XObject << /Sheet ' + (4 + i) + ' 0 R >> >> /Contents 3 0 R';
    object('/Type /Page /Parent 2 0 R /Resources ' + body);
  }
  const xref = length;
  write('xref\n0 ' + offsets.length + '\n0000000000 65535 f \n');
  for (const pos of offsets.slice(1)) write(String(pos).padStart(10, '0') + ' 00000 n \n');
  write('trailer\n<< /Root 1 0 R /Size ' + offsets.length + ' >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(bytes, {type: 'application/pdf'});
}
