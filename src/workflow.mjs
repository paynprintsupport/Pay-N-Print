import {lineQuote} from './pricing.mjs';
export const MAX_BYTES=512*1024;
export const HOURS=24;
export const steps=['pending','paid','queued','simulated','collected'];
export class PilotError extends Error {}
export function ensure(test,code='invalid'){if(!test)throw new PilotError(code)}
export function newOrder({id,owner,pages,copies,paper,sides,mode,now=Date.now()}){
  ensure(typeof id==='string'&&/^[0-9a-f]{32}$/.test(id)&&typeof owner==='string'&&owner);
  ensure(['demo','razorpay-test'].includes(mode));
  ensure(['A4','Letter','Legal'].includes(paper)&&copies<=20&&pages<=100);
  let quote;
  try {quote=lineQuote(pages,copies,paper,sides)} catch {throw new PilotError('invalid')}
  return {id,owner,...quote,mode,state:'pending',created:now,updated:now,
    expires:now+HOURS*3600000,history:[{state:'pending',at:now}]};
}
// A server action authenticates the actor and, for payment, verifies the provider first.
export function advance(row,actor,action,now=Date.now()){
  ensure(row&&row.expires>now,'expired');
  const owner=actor.uid===row.owner&&actor.role==='customer';
  const permitted={
    pay:[owner&&row.mode==='demo','pending','paid'],
    capture:[actor.role==='provider'&&row.mode==='razorpay-test','pending','paid'],
    cancel:[owner&&!row.external&&!row.reserved,'pending','cancelled'],
    release:[actor.role==='staff','paid','queued'],
    simulate:[actor.role==='agent','queued','simulated'],
    collect:[actor.role==='staff','simulated','collected']
  };
  ensure(Object.hasOwn(permitted,action),'invalid');
  const [allowed,from,state]=permitted[action];
  ensure(allowed,'forbidden');
  if(row.state===state)return row;
  ensure(row.state===from,'conflict');
  return {...row,state,updated:now,history:[...row.history,{state,at:now}]};
}
export function publicRow(row){
  const {owner,hash,external,reserved,payment,expireAt,stationSession,stationUntil,stationReady,...safe}=row;
  return {...safe,checkoutStarted:!!(external||reserved)};
}
