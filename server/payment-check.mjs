import {ensure} from '../src/workflow.mjs';
import {matchesCapture} from './razorpay.mjs';

// Keep provider calls outside Firestore transactions. A read only authorizes
// the same order, owner, document, quote and capture for a short interval.
const fields=['id','mode','owner','external','payment','hash','paper','pages','copies','sides','amount','expires'];
function sameOrder(row, before) {
  return row && fields.every(field => row[field] === before[field]);
}
export async function checkForRelease(db, row, provider) {
  if (row.mode === 'demo') return null;
  ensure(row.mode === 'razorpay-test' && provider?.client && row.expires > Date.now(), 'conflict');
  ensure(/^order_[A-Za-z0-9]+$/.test(row.external) && /^pay_[A-Za-z0-9]+$/.test(row.payment),'payment');
  const at = Date.now();
  // A provider outage leaves the order intact for a later retry.
  const current = await provider.client.fetchPayment(row.payment);
  if (current?.id === row.payment && matchesCapture(current,row.external,row.amount)) return {row,at};

  // Remove a mismatched job from both dispatch routes, including a lease in
  // progress. Only staff can request a fresh check to restore it.
  const ref=db.collection('pilotOrders').doc(row.id);
  await db.runTransaction(async tx => {
    const live=(await tx.get(ref)).data();
    if (!sameOrder(live,row) || !['paid','queued'].includes(live.state) || live.paymentHold) return;
    tx.update(ref,{paymentHold:true,updated:Date.now(),stationReady:false,stationSession:null,stationUntil:0});
  });
  ensure(false,'payment');
}
export function requireCheck(row, check, restore=false, now=Date.now()) {
  ensure(!row.paymentHold || restore,'payment');
  if (row.mode==='demo') return;
  ensure(row.mode==='razorpay-test' && check && sameOrder(row,check.row) && row.expires > now &&
    check.at <= now && now - check.at <= 30000,'payment');
}
