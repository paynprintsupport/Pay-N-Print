// This agent can only finish simulations. No printer APIs, payment keys or files.
import {setTimeout as delay} from 'node:timers/promises';
import {lineQuote} from '../src/pricing.mjs';
const token=process.env.PNP_AGENT_TOKEN||'';
const url=new URL(process.env.PNP_PILOT_ORIGIN||'http://127.0.0.1:5173');
if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||
   (url.protocol!=='https:'&&!(url.hostname==='127.0.0.1'&&url.protocol==='http:'))||
   ['paynprint.shop','www.paynprint.shop','pay-n-print.vercel.app'].includes(url.hostname)||
   token.length<32)throw Error('Configure a test origin and a dedicated device token.');
async function call(action,id){
  const reply=await fetch(new URL('/api/pilot',url),{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{'X-PnP-Agent':token,'Content-Type':'application/json'},body:JSON.stringify({action,id})});
  if(!reply.ok)throw Error('Pilot API returned '+reply.status+'. Check the queue before retrying.');
  return reply.json();
}
async function tick(){
  const {id}=await call('next');
  if(!id)return false;
  const row=await call('simulate',id);
  const quote=lineQuote(row.pages,row.copies,row.paper,row.sides);
  if(row.state!=='simulated'||row.id!==id||row.amount!==quote.amount||row.sheets!==quote.sheets)throw Error('Check simulation result.');
  console.log('SIMULATED',row.id.slice(0,8),row.sheets,'sheets. No paper used.');
  return true;
}
const watch=process.argv.includes('--watch');
do{
  if(!await tick()&&!watch)console.log('No released jobs.');
  if(watch)await delay(5000);
}while(watch);
