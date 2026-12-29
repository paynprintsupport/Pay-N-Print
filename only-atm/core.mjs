// Pure domain rules. Server adapters must authenticate callers and persist atomically.
export const MAX_PAGES_PER_FILE = 50;
export const PAPER_SIZE = 'A4';
export function kioskLinks({origin, kioskId, whatsappNumber}) {
  const base = new URL(origin);
  if (base.protocol !== 'https:') throw new Error('HTTPS required');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(kioskId)) throw new Error('Invalid kiosk ID');
  if (!/^[1-9][0-9]{7,14}$/.test(whatsappNumber)) throw new Error('Invalid WhatsApp number');
  const web = new URL('/print/' + kioskId, base).href;
  return {web, whatsapp: 'https://wa.me/' + whatsappNumber + '?text=' + encodeURIComponent('Print ' + kioskId + ' ' + web)};
}
// Use trusted, converted PDF page counts and server-owned prices only.
export function quote(files, ratesPaise) {
  if (!Array.isArray(files) || !files.length) throw new Error('Files required');
  let total = 0;
  for (const f of files) {
    if (!Number.isInteger(f.pages) || f.pages < 1 || f.pages > MAX_PAGES_PER_FILE) throw new Error('Page limit');
    if (!Number.isSafeInteger(f.copies) || f.copies < 1) throw new Error('Invalid copies');
    if (!['bw','colour'].includes(f.mode)) throw new Error('Invalid print mode');
    const rate = ratesPaise[f.mode];
    if (!Number.isSafeInteger(rate) || rate <= 0) throw new Error('Price not configured');
    total += f.pages * f.copies * rate;
    if (!Number.isSafeInteger(total)) throw new Error('Amount overflow');
  }
  return {amountPaise: total, currency:'INR', paperSize:PAPER_SIZE};
}
export const transitions = Object.freeze({
  created:['uploading','cancelled'],
  uploading:['processing','failed','cancelled'],
  processing:['awaiting_payment','failed'],
  awaiting_payment:['paid','cancelled'],
  paid:['queued','refund_pending'],
  queued:['printing','print_review'],
  printing:['completed','print_review'],
  print_review:['completed','refund_pending'],
  refund_pending:['refunded'],
  completed:[], refunded:[], cancelled:[], failed:[]
});
// paid transition must ONLY be called after server-side gateway verification.
// Queue claims and payment IDs require durable unique constraints.
// Uncertain physical printing must not be automatically retried.
export function canTransition(from,to) {
  return Object.hasOwn(transitions,from) && transitions[from].includes(to);
}
