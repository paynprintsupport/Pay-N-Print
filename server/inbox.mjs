import {checkForRelease, requireCheck} from './payment-check.mjs';
import { advance, ensure } from '../src/workflow.mjs';
import { lineQuote } from '../src/pricing.mjs';

export const claimTime = 10 * 60 * 1000;
export function eligible(row) {
  return row.paper === 'A4' && row.pages > 0 && row.copies > 0 && row.copies <= 3 &&
    row.pages * row.copies <= 10;
}
export function available(row, session, mode, now) {
  return !row?.paymentHold && row?.stationConsent === true && row.stationReady === true && row.state === 'queued' &&
    row.mode === mode && row.expires > now && eligible(row) &&
    (!row.stationSession || row.stationSession === session || row.stationUntil <= now);
}
export function verifyOrder(row) {
  const quote = lineQuote(row.pages, row.copies, row.paper, row.sides);
  ensure(eligible(row) && row.amount === quote.amount && row.sheets === quote.sheets &&
    row.impressions === quote.impressions, 'conflict');
}
export function finishStation(row, session, now) {
  ensure(row.stationConsent && row.stationSession === session, 'conflict');
  if (['simulated', 'collected'].includes(row.state)) return row;
  ensure(!row.paymentHold && row.stationReady && row.stationUntil > now, 'conflict');
  verifyOrder(row);
  return { ...advance(row, {role:'agent'}, 'simulate', now), stationReady:false, stationUntil:0 };
}

// A sandbox has one registered receiver. Separate sessions compete for an expiring claim.
// The original job and its PDF must still match on the final transaction.
export async function stationInbox(db, settings, input, pdfInfo, provider) {
  const {session, action, id} = input;
  ensure(settings.station && typeof session === 'string' && /^[a-f0-9]{32}$/.test(session),'forbidden');
  const jobs = db.collection('pilotOrders');
  const files = db.collection('pilotFiles');
  async function documentFor(t, row) {
    const data = (await t.get(files.doc(row.id))).data();
    const info = await pdfInfo(data?.pdf);
    ensure(row.hash === info.hash && row.pages === info.pages,'pdf');
    return data.pdf;
  }
  if (action === 'stationDone') {
    ensure(typeof id === 'string' && /^[a-f0-9]{32}$/.test(id));
    const ref=jobs.doc(id);
    let check=null;
    if(settings.mode==='razorpay-test'){
      const current=(await ref.get()).data();
      ensure(current?.id===id && current.mode===settings.mode && current.expires>Date.now(),'missing');
      if(finishStation(current,session,Date.now())!==current)check=await checkForRelease(db,current,provider);
    }
    return db.runTransaction(async t => {
      const row = (await t.get(ref)).data();
      ensure(row?.id === id && row.mode === settings.mode && row.expires > Date.now(), 'missing');
      const next = finishStation(row, session, Date.now());
      if (next !== row) {
        await documentFor(t, row);
        requireCheck(row,check);
        t.set(ref, next);
        t.delete(files.doc(id));
      }
      return {id, state:next.state};
    });
  }
  ensure(action === 'stationNext','forbidden');
  const query = jobs.where('stationReady','==',true).where('expires','>',Date.now()).orderBy('expires').limit(100);
  // Choose a candidate without reserving or reading its file. Another
  // station may win between this query and the transaction below.
  const now = Date.now();
  const rows = (await query.get()).docs.map(d => {
      const row = d.data();
      ensure(d.id === row.id, 'conflict');
      return row;
    }).filter(r => available(r, session, settings.mode, now));
  const chosen = rows.find(r => r.stationSession === session) || rows[0];
  if (!chosen) return {job:null};
  verifyOrder(chosen);
  const check=await checkForRelease(db,chosen,provider);
  return db.runTransaction(async t => {
    const ref=jobs.doc(chosen.id);
    const row=(await t.get(ref)).data();
    const now=Date.now();
    if (row?.id!==chosen.id || !available(row,session,settings.mode,now)) return {job:null};
    requireCheck(row,check);
    verifyOrder(row);
    const pdf = await documentFor(t, row);
    const until = Math.min(row.expires, now + claimTime);
    requireCheck(row,check);
    t.update(ref, {stationSession:session, stationUntil:until});
    const {id,pages,copies,sides,sheets,amount,hash} = row;
    return {job:{id,pages,copies,sides,sheets,amount,hash,pdf,remaining:until-now}};
  });
}
