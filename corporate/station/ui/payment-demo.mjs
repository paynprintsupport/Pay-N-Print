// Browser-only exercise. A pending ticket has no pickup code and cannot print.
export const paymentLabels = {
  delayDemo: ['Try a payment delay · ₹0', 'చెల్లింపు ఆలస్యమైతే? · ₹0'],
  q_waiting: ['Demo · Awaiting confirmation', 'డెమో · నిర్ధారణ కోసం వేచి ఉంది'],
  q_confirmed: ['Demo · Payment confirmed', 'డెమో · చెల్లింపు నిర్ధారణ అయింది'],
  delayedTitle: ['Did the payment go through?', 'చెల్లింపు పూర్తయిందా?'],
  delayedText: [
    'Imagine checkout closed before you saw a result. Check this order before paying again.',
    'ఫలితం కనిపించే ముందే చెకౌట్ మూసుకుపోయిందని అనుకోండి. మళ్లీ చెల్లించే ముందు ఈ ఆర్డర్ స్థితి చూడండి.',
  ],
  tabHint: [
    'You can reload this tab to try recovery. Only the demo status and print settings are saved.',
    'ఈ ట్యాబ్‌ను రీలోడ్ చేసి చూడవచ్చు. డెమో స్థితి, ప్రింట్ సెట్టింగులు మాత్రమే సేవ్ అవుతాయి.',
  ],
  checkStatus: ['Check demo payment', 'డెమో చెల్లింపు స్థితి చూడండి'],
  onceTitle: ['One order confirmed', 'ఒక ఆర్డర్ నిర్ధారణ అయింది'],
  onceText: [
    'No money moved. Try a second confirmation or act as staff to release the order.',
    'డబ్బు కట్ కాలేదు. మళ్లీ నిర్ధారణ పంపి చూడండి లేదా సిబ్బందిగా ఆర్డర్‌ను క్యూకి పంపండి.',
  ],
  again: ['Repeat confirmation', 'మళ్లీ నిర్ధారణ పంపండి'],
  ignoredTitle: ['Duplicate ignored', 'రెండో నిర్ధారణను విస్మరించాం'],
  ignoredText: [
    'Still one order. The duplicate added no charge and no extra print job.',
    'ఒకే ఆర్డర్ ఉంది. అదనంగా డబ్బు కట్ కాలేదు. మరో ప్రింట్ ఆర్డర్ రాలేదు.',
  ],
  asStaff: ['Send to demo queue as staff', 'సిబ్బందిగా డెమో క్యూకి పంపండి'],
};

export const key = 'pnp.delay.v1';
const maxAge = 15 * 60 * 1000;

export function beforeQueue(order) {
  return order?.state === 'waiting' || order?.state === 'confirmed';
}

export function paymentStep(order, action) {
  if (!beforeQueue(order)) return order;
  if (action === 'check') {
    if (order.state === 'waiting') return { ...order, state: 'confirmed' };
    return { ...order, repeated: true };
  }
  if (action === 'approve' && order.state === 'confirmed') return { ...order, state: 'queued' };
  return order;
}

// Explicit allowlist. Never persist a document, its name or the pickup code.
export function snapshot(order) {
  if (!beforeQueue(order)) return null;
  const { pages, copies, duplex, state, started, repeated, color } = order;
  return JSON.stringify({ pages, copies, duplex, ...(color===true?{color:true}:{}),state, started, repeated: !!repeated });
}

export function restore(data, now = Date.now()) {
  try {
    const { pages, copies, duplex, state, started, repeated, color } = JSON.parse(data);
    if (
      (color!==undefined&&color!==true)||(color&&pages>6)||!Number.isInteger(pages) || !Number.isInteger(copies) || pages < 1 ||
      copies < 1 || copies > 3 || pages * copies > 10 || typeof duplex !== 'boolean' ||
      !Number.isSafeInteger(started) || started > now || now - started >= maxAge ||
      !beforeQueue({ state }) || typeof repeated !== 'boolean' || (repeated && state !== 'confirmed')
    ) return null;
    return { id: 'PN-TEST', pages, copies, duplex, ...(color?{color:true}:{}),state, started, repeated };
  } catch {
    return null;
  }
}
