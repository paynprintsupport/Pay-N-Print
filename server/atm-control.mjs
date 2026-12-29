// Q12 is one paired physical station. Shop portal credentials never control it.
const POLICY='_q12Policy', PULSE='_q12Pulse';
const defaults={mode:'open',schedule:false,from:'08:00',to:'20:00',copies:3,sheets:6};
const time=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const valid=(p)=>['open','paper','service','break'].includes(p.mode)&&typeof p.schedule==='boolean'&&
 time(p.from)&&time(p.to)&&(!p.schedule||p.from!==p.to)&&Number.isInteger(p.copies)&&p.copies>=1&&
 p.copies<=3&&Number.isInteger(p.sheets)&&p.sheets>=1&&p.sheets<=6&&p.copies<=p.sheets;
function policy(row){
 const config=row?.record?.config??defaults;
 if(!valid(config))throw Error('Invalid station configuration');
 return config;
}
export function admission(config,now){
 if(config.mode!=='open')return config.mode;
 if(!config.schedule)return 'open';
 const local=new Date(now+19800000).toISOString().slice(11,16);
 const {from,to}=config;
 return (from<to?local>=from&&local<to:local>=from||local<to)?'open':'hours';
}
const terminal=['cleared','unpaid','review'];
const stages=['open','linked','file','sent','payment','creating','progress','submitted','hold','closed',...terminal];
export function stationControl(store){
 let next=0,last='';
 async function controls(now){
  const config=policy(await store.read(POLICY));
  return {reason:admission(config,now),copies:config.copies,sheets:config.sheets};
 }
 // Store operational signals, never the QR, customer, file or checkout link.
 // Recording these signals is best effort. It cannot authorize a print.
 async function signal(stage,now,sheets=0,until=0){
  if(!stages.includes(stage))return;
  const final=terminal.includes(stage);
  if(!final&&stage===last&&now<next)return;
  for(let attempt=0;attempt<2;attempt++){
   const item=await store.read(PULSE);
   const prev=item?.record;
   if(!final&&prev?.seen>=now)return;
   let recent=prev?.recent||[];
   if(final)recent=[{stage,at:now,sheets},...recent].slice(0,50);
   const latest=prev?.seen>now?prev:{stage,seen:now,until};
   try{
    await store.write({id:PULSE,stage:latest.stage,seen:latest.seen,until:latest.until||0,recent},item?.tag);
    last=stage;next=now+35000;return;
   }catch(e){if(e.status!==409||attempt)throw e}
  }
 }
 async function snapshot(now,owner=false){
  const [item,ref]=await Promise.all([store.read(POLICY),store.read(PULSE)]);
  const config=policy(item),pulse=ref?.record;
  const reason=admission(config,now);
  const fresh=pulse&&pulse.seen<=now&&now-pulse.seen<70000&&(!pulse.until||now<pulse.until);
  const state=reason!=='open'?reason:!fresh?'unknown':pulse.stage==='open'?'connected':
   ['closed','review','hold','cleared','unpaid'].includes(pulse.stage)?'waiting':'busy';
  const info={state,sheets:config.sheets,copies:config.copies,...(config.schedule?{from:config.from,to:config.to}:{})};
  if(!owner)return info;
  return {...info,config,revision:item?.record?.revision||0,seen:pulse?.seen||0,stage:pulse?.stage||'',
   changes:item?.record?.changes||[],recent:pulse?.recent||[]};
 }
 async function edit(body,now,fail){
  const {mode,schedule,from,to,copies,sheets}=body;
  const config={mode,schedule,from,to,copies,sheets};
  if(!valid(config))fail('details');
  const old=await store.read(POLICY);
  if(body.revision!==(old?.record?.revision||0))fail('changed',409);
  const changes=[{at:now,before:policy(old),after:config},...(old?.record?.changes||[])].slice(0,25);
  await store.write({id:POLICY,config,revision:body.revision+1,changes},old?.tag);
  return snapshot(now,true);
 }
 return {controls,signal,snapshot,edit};
}
