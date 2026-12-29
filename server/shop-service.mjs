import {stationControl} from './atm-control.mjs';
import {createHash, randomBytes, scrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {sandbox} from './gateway-test.mjs';
import {shopQuote} from '../src/pricing.mjs';

const derive = promisify(scrypt);
const idPattern = /^[A-F0-9]{12}$/;
const hash = value => createHash('sha256').update(value).digest('hex');
const fresh = n => randomBytes(n).toString('hex').toUpperCase();
const maxAge = 8*3600*1000;
const fail = (error, status=400) => { throw new ShopError(error,status); };
export class ShopError extends Error {
  constructor(name,status){ super(name); this.status=status; }
}
async function password(value,salt) {
  if (typeof value!=='string'||value.trim().length<10||value.length>128) fail('password');
  return derive(value,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024});
}
const active = j=>!['cancelled','collected'].includes(j.status);
const paid = j=>['cash','upi'].includes(j.receipt);
const safeJob = ({ref,pages,copies,sides,sheets,amount,created,updated,status,receipt='unpaid',source='counter',fileUntil=0,strict=false,claimedAt=0,color=false,station})=>
  ({ref,pages,copies,sides,sheets,amount,created,updated,status,receipt,source,fileUntil,strict,claimedAt,color,...(station?{station:{
    reviewAt:station.reviewAt||0,readyAt:station.readyAt||0,collectedAt:station.collectedAt||0
  }}:{})});
const rules=r=>({colorRate:r.colorRate||0,strict:!!r.strict,oddSingle:r.oddSingle??!r.duplexRate,maxCopies:r.maxCopies||3,maxSides:r.maxSides||10});
const account = r=>({...rules(r),id:r.id,name:r.name,revision:r.revision,created:r.created,slug:r.slug||'',rate:r.rate??200,duplexRate:r.duplexRate||0,
  tagline:r.tagline||'',theme:r.theme||'blue',accepting:r.accepting!==false,requireAgent:!!r.requireAgent,
  paused:!!r.paused,plan:r.plan||'Pilot',expiry:r.expiry||'',fee:r.fee||0});
const ownerJob=j=>({...safeJob(j),confirmedBy:j.confirmedBy||'',refundedBy:j.refundedBy||''});
const visible = (r,member='')=>member?
  {id:r.id,name:r.name,revision:r.revision,rate:r.rate??200,duplexRate:r.duplexRate||0,...rules(r),member,
    jobs:r.jobs.filter(active).map(safeJob)}:
  {...account(r),releaseUntil:r.device?.release?r.device.until:0,jobs:r.jobs.map(ownerJob),team:(r.team||[]).map(({id,name})=>({id,name}))};
const summary = r=>({...account(r),count:r.jobs.length,open:r.jobs.filter(active).length,
  done:r.jobs.filter(j=>j.status==='collected').length,cancelled:r.jobs.filter(j=>j.status==='cancelled').length,
  received:r.jobs.filter(paid).reduce((n,j)=>n+j.amount,0),
  refunded:r.jobs.filter(j=>j.receipt==='refunded').reduce((n,j)=>n+j.amount,0)});
const rateOK=n=>Number.isInteger(n)&&n>=50&&n<=20000;
const slugOK=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(s)&&
  !['admin','api','atm','demo','shop','shops','order','track','login','help','paynprint','www','support','owner','about','contact','pay','privacy','terms','dashboard','register','assets','payment','billing','superadmin'].includes(s);
const tokenOK=x=>typeof x==='string'&&/^[A-F0-9]{64}$/.test(x);
const closed=(r,now)=>r.paused||(r.expiry&&Date.parse(r.expiry+'T18:30:00Z')<=now);
const isDate=x=>x===''||typeof x==='string'&&/^20[0-9]{2}-[01][0-9]-[0-3][0-9]$/.test(x)&&
  !isNaN(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const okPwd=async(r,pwd)=>timingSafeEqual(Buffer.from(r.verifier,'hex'),await password(pwd,r.salt));
async function setPassword(r,pwd){
  if(typeof pwd!=='string'||pwd.trim().length<12)fail('password');
  r.salt=fresh(16);
  r.verifier=(await password(pwd,r.salt)).toString('hex');
  r.sessions=[];
}
async function owner(store,now,b,cookie,setup){
  const found=await store.read('_owner');
  const r=found?.record;
  const valid=typeof setup==='string'&&/^[a-f0-9]{64}$/.test(setup);
  const signed=r&&tokenOK(cookie)&&r.sessions.some(s=>s.until>now&&s.key===hash(cookie));
  if(b.action==='adminState')return {data:{active:!!r,configured:valid,authenticated:!!signed}};
  const issue=async(record)=>{
    const session=fresh(32);
    record.sessions=[{key:hash(session),until:now+3600000}];
    record.fails=record.locked=0;
    await store.write(record,found?.tag);
    return {session,data:{authenticated:true}};
  };
  if(b.action==='adminSetup'){
    if(r||!valid||typeof b.code!=='string'||!timingSafeEqual(Buffer.from(hash(b.code.trim())),Buffer.from(setup)))fail('login',401);
    const a={id:'_owner',created:now};
    await setPassword(a,b.password);
    return issue(a);
  }
  if(b.action==='adminLogin'){
    if(!r)fail('login',401);
    if(r.locked>now)fail('wait',429);
    if(!await okPwd(r,b.password)){
      if(++r.fails>=6){r.fails=0;r.locked=now+60000;}
      await store.write(r,found.tag);fail('login',401);
    }
    return issue(r);
  }
  if(!signed)fail('expired',401);
  if(b.action==='adminLogout'){
    r.sessions=[];await store.write(r,found.tag);return {data:{},session:''};
  }
  if(b.action==='adminPassword'){
    if(!await okPwd(r,b.current))fail('login',401);
    await setPassword(r,b.password);
    return issue(r);
  }
  if(b.action==='adminStation')return {data:await stationControl(store).snapshot(now,true)};
  if(b.action==='adminStationSave')return {data:await stationControl(store).edit(b,now,fail)};
  if(b.action==='adminList'){
    if(b.cursor!==undefined&&(typeof b.cursor!=='string'||b.cursor.length>2048))fail('details');
    const {ids,cursor}=await store.ids(b.cursor);
    const shops=[];
    for(let i=0;i<ids.length;i+=4){
      const batch=await Promise.all(ids.slice(i,i+4).filter(checkID).map(id=>store.read(id)));
      for(const item of batch)if(item&&checkID(item.record.id))shops.push(summary(item.record));
    }
    return {data:{shops,cursor}};
  }
  if(!checkID(b.id))fail('details');
  const item=await store.read(b.id);
  const shop=item?.record;
  if(!shop||shop.id!==b.id)fail('changed',409);
  if(b.action==='adminUpdate'){
    if(b.revision!==shop.revision)fail('changed',409);
    const {plan,expiry,fee,paused,rate}=b;
    if(!['Pilot','Monthly','Annual','Franchise'].includes(plan)||!isDate(expiry)||!Number.isInteger(fee)||
      fee<0||fee>100000000||!rateOK(rate)||typeof paused!=='boolean')fail('details');
    const before=account(shop);
    const extra={};
    if(b.portal!==undefined){
      if(!b.portal||typeof b.portal!=='object')fail('details');
      const {channel,maxCopies,maxSides,colorRate,duplexRate,oddSingle}=b.portal;
      if(!['auto','open','stop'].includes(channel)||!Number.isInteger(maxCopies)||maxCopies<1||maxCopies>3||
        !Number.isInteger(maxSides)||maxSides<1||maxSides>10||typeof oddSingle!=='boolean'||
        (colorRate!==0&&!rateOK(colorRate))||(duplexRate!==0&&!rateOK(duplexRate)))fail('details');
      Object.assign(extra,{accepting:channel!=='stop',requireAgent:channel==='stop'?!!shop.requireAgent:channel==='auto',
        maxCopies,maxSides,colorRate,duplexRate,oddSingle});
    }
    Object.assign(shop,{plan,expiry,fee,paused,rate,...extra});
    if(paused||closed(shop,now)){shop.device=null;shop.sessions=[];}
    shop.revision++;
    shop.history=[{time:now,before,after:account(shop)},...(shop.history||[])].slice(0,50);
    await store.write(shop,item.tag);
  }else if(b.action!=='adminDetail')fail('details');
  return {data:{...summary(shop),releaseUntil:shop.device?.release?shop.device.until:0,agent:await availability(store,shop,now),jobs:shop.jobs.map(ownerJob),history:shop.history||[]}};
}

const ticket = (shop, secret, now,member='') => {
  shop.sessions = [...shop.sessions.filter(s=>s.until>now).slice(-7),{key:hash(secret),until:now+maxAge,member}];
  return shop.id+'.'+secret;
};
const transitions = {
  waiting:['printing','cancelled'],printing:['ready','cancelled'],ready:['collected'],collected:[],cancelled:[],
};
const checkID = value => typeof value==='string' && idPattern.test(value);

async function availability(store,shop,now){
  const idle={state:'disconnected',duplex:false,seen:0};
  if(!shop.device?.agent||shop.device.until<=now||closed(shop,now))return idle;
  const r=(await store.read('_pulse_'+shop.id).catch(()=>null))?.record;
  if(!r||r.key!==shop.device.key)return idle;
  const fresh=now-r.time<150000&&now>=r.time;
  return {state:fresh?r.state:'stale',duplex:fresh&&r.duplex,color:fresh&&!!r.color,colorDuplex:fresh&&!!r.colorDuplex,seen:r.time};
}
async function mayOrder(store,shop,now){
  if(closed(shop,now)||shop.accepting===false)return {open:false,duplex:false};
  if(shop.strict&&(!shop.device?.release||shop.device.until<=now))return {open:false,duplex:false};
  if(!shop.requireAgent&&!shop.colorRate)return {open:true,duplex:true};
  const a=await availability(store,shop,now);
  const ink=a.state==='ready'&&a.color&&shop.colorRate;
  return {open:!shop.requireAgent||a.state==='ready',duplex:!shop.requireAgent||a.duplex,
    ...(shop.colorRate?{colorRate:ink||0,colorDuplex:!!(ink&&a.colorDuplex)}:{})};
}
// A successful claim can authorize status changes on that order only.
// The station keeps the random claim nonce in memory. Pairing changes
// invalidate the digest. Original files and pickup codes stay out of this API.
const updateDigest=(shop,ref,attempt)=>hash(shop.device.key+':'+ref+':'+attempt);
async function stationUpdate(store,b,now){
  if(!checkID(b.id)||!tokenOK(b.attempt)||typeof b.ref!=='string'||!/^PN-[A-F0-9]{12}$/.test(b.ref))fail('expired',401);
  const item=await store.read(b.id);
  const shop=item?.record;
  const j=shop?.jobs?.find(row=>row.ref===b.ref);
  if(!j?.strict||!j.claimedAt||closed(shop,now)||!shop.device?.agent||!shop.device.release||shop.device.until<=now||
    now<j.claimedAt||now-j.claimedAt>=65*60000||j.syncDigest!==updateDigest(shop,b.ref,b.attempt))fail('expired',401);
  const event=b.event;
  if(!['review','ready','collected'].includes(event)||b.sheets!==j.sheets)fail('details');
  if(!paid(j)||j.status==='cancelled')fail('held',403);
  const ack={data:{ref:j.ref,event,recorded:true}};
  const station=j.station??={};
  // A retry after a lost acknowledgement cannot repeat a transition or
  // move a manually completed order backwards.
  if(station[event+'At'])return ack;
  if(event==='review'){
    if(j.status!=='printing')fail('held',403);
  }else if(event==='ready'){
    if(j.status!=='printing'&&j.status!=='ready')fail('held',403);
    j.status='ready';
  }else{
    if(!station.readyAt||j.status!=='ready')fail('held',403);
    j.status='collected';
  }
  station[event+'At']=now;
  j.updated=now;
  shop.revision++;
  await store.write(shop,item.tag);
  return ack;
}

// All reads outside the active account use a separate, scoped credential.
export function shopService(store, clock=Date.now, setup=process.env.PNP_OWNER_SETUP_SHA256) {
  return async (body, cookie='')=>{
    const now=clock();
    const {action} = body;
    if(action.startsWith('admin'))return owner(store,now,body,cookie,setup);
    if(action==='stationUpdate')return stationUpdate(store,body,now);
    if(['stationJobs','stationPulse','stationFile','stationClaim'].includes(action)){
      const [id,code,...extra]=String(body.link).split('.');
      if(!checkID(id)||!tokenOK(code)||extra.length)fail('expired',401);
      const accountItem=await store.read(id);
      const shop=accountItem?.record;
      if(!shop?.device||closed(shop,now)||shop.device.until<=now||shop.device.key!==hash(code))fail('expired',401);
      let state='manual',duplex=false;
      if(action!=='stationJobs'){
        if(!shop.device.agent)fail('expired',401);
        if(action==='stationClaim'){
          const j=shop.jobs.find(j=>j.ref===body.ref);
          if(!shop.device.release||!j?.strict||!paid(j)||j.status!=='waiting'||j.claimedAt||j.fileUntil<=now||
            !j.fileKey||body.binding!==hash(j.fileKey)||body.pages!==j.pages||body.copies!==j.copies||
            (body.color??false)!==!!j.color||body.sides!==j.sides||body.amount!==j.amount||!tokenOK(body.attempt))fail('held',409);
          // Commit once before allowing the Windows call. A lost reply stays in review.
          if(body.sync===true)j.syncDigest=updateDigest(shop,j.ref,body.attempt);
          j.status='printing';j.claimedAt=now;j.updated=now;shop.revision++;
          await store.write(shop,accountItem.tag);
          return {data:{ref:j.ref,attempt:body.attempt,permitted:true,...(body.sync===true?{sync:true}:{})}};
        }
        if(action==='stationFile'){
          const j=shop.jobs.find(j=>j.ref===body.ref);
          if(!j?.fileKey||j.status!=='waiting'||j.fileUntil<=now)fail('unknown',404);
          if(j.color&&body.protocol!==3)fail('held',409);
          if(j.strict&&(!paid(j)||!shop.device.release||![2,3].includes(body.protocol)))fail('held',409);
          return {data:{file:await store.file(shop.id,j.fileKey),binding:j.strict?hash(j.fileKey):undefined}};
        }
        state=body.state;
        if(!['ready','offline','busy','attention','stopped'].includes(state)||typeof body.duplex!=='boolean')fail('details');
        duplex=state==='ready'&&body.duplex;
        const color=state==='ready'&&body.color===true;
        const colorDuplex=color&&duplex&&body.colorDuplex===true;
        const pulseId='_pulse_'+id;
        const old=await store.read(pulseId);
        if(old?.record.key===shop.device.key&&old.record.time>now)fail('changed',409);
        await store.write({id:pulseId,state,duplex,color,colorDuplex,time:now,key:shop.device.key},old?.tag);
      }
      return {data:{name:shop.name,until:shop.device.until,state,duplex,jobs:shop.jobs.filter(active).map(safeJob)}};
    }
    if(['profile','order','track','cancel'].includes(action)){
      if(!slugOK(body.slug))fail('unknown',404);
      const alias=(await store.read('_url_'+body.slug))?.record;
      const item=checkID(alias?.shop)?await store.read(alias.shop):null;
      const shop=item?.record;
      if(!shop||shop.slug!==body.slug)fail('unknown',404);
      if(action==='profile')return {data:{...rules(shop),name:shop.name,slug:shop.slug,rate:shop.rate??200,
        duplexRate:shop.duplexRate||0,theme:shop.theme||'blue',tagline:shop.tagline||'',...await mayOrder(store,shop,now)}};
      if(!tokenOK(body.token)||typeof body.ref!=='string'||!/^PN-[A-F0-9]{12}$/.test(body.ref))fail('details');
      let job=shop.jobs.find(j=>j.ref===body.ref);
      const tracking=hash(body.token);
      if(action==='order'&&!job){
        const permission=await mayOrder(store,shop,now);
        if(!permission.open||body.sides==='double'&&!permission.duplex)fail('paused',403);
        if(body.color===true){
          if(!permission.colorRate||body.colorRate!==permission.colorRate||body.sides==='double'&&!permission.colorDuplex)fail('changed',409);
          if(body.pages>6)fail('limit',400);
        }else if(body.rate!==(shop.rate??200)||body.sides==='double'&&(body.duplexRate||0)!==(shop.duplexRate||0))fail('changed',409);
        const limits=rules(shop);
        if(!body.color&&shop.duplexRate&&body.sides==='double'&&limits.oddSingle!==!!body.oddSingle)fail('changed',409);
        if(body.copies>limits.maxCopies||body.pages*body.copies>limits.maxSides)fail('limit',400);
        if(shop.jobs.filter(j=>j.source==='online'&&active(j)).length>=100)fail('full',409);
        job=addJob(shop,body,now);
        job.source='online';job.tracking=tracking;
        if(!!body.strict!==!!shop.strict)fail('changed',409);
        if(shop.strict){
          if(!body.file)fail('fileRequired');
          job.strict=true;
        }
        if(body.file!==undefined){
          if(typeof body.file!=='string'||body.file.length>2800000)fail('details');
          const buf=Buffer.from(body.file,'base64');
          if(buf.length<70||buf.length>2097152||buf.subarray(0,4).toString()!==(job.color?'PNP3':'PNP2')||
            'PN-'+buf.subarray(4,10).toString('hex').toUpperCase()!==job.ref)fail('details');
          job.fileKey=fresh(16);job.fileUntil=now+86400000;
          await store.saveFile(shop.id,job.fileKey,buf);
        }
        shop.revision++;
        await store.write(shop,item.tag);
      }else{
        if(!job||job.tracking!==tracking)fail('unknown',404);
        if(action==='cancel'){
          if(job.status!=='waiting'||job.receipt)fail('changed',409);
          job.status='cancelled';job.updated=now;shop.revision++;
          await store.write(shop,item.tag);
        }
      }
      return {data:{name:shop.name,job:safeJob(job)}};
    }
    if(action==='register'){
      const name=typeof body.name==='string'?body.name.trim().normalize('NFC'):'';
      if (!name || name.length>60 || /[\x00-\x1f\x7f<>]/.test(name) || body.agree!==true)fail('details');
      const salt=fresh(16), id=fresh(6);
      const verifier=(await password(body.password,salt)).toString('hex');
      const shop={id,name,salt,verifier,sessions:[],jobs:[],revision:1,fails:0,locked:0,created:now};
      const session=ticket(shop,fresh(32),now);
      await store.write(shop);
      return {data:{...visible(shop),agent:await availability(store,shop,now)},session};
    }
    if(action==='login'){
      const loginID=typeof body.id==='string'?body.id.trim().toUpperCase():'';
      if(!/^[A-F0-9]{12}(-[A-F0-9]{8})?$/.test(loginID))fail('login',401);
      const [id,member='']=loginID.split('-');
      const found=await store.read(id);
      const shop=found?.record;
      const user=member?shop?.team?.find(t=>t.id===member):shop;
      if(user?.locked>now)fail('wait',429);
      const value=await password(body.password,user?.salt||fresh(16));
      if(!user||!shop||shop.id!==id)fail('login',401);
      if(!timingSafeEqual(Buffer.from(user.verifier,'hex'),value)){
        user.fails=(user.fails||0)+1;
        if(user.fails>=5){user.locked=now+60000;user.fails=0;}
        await store.write(shop,found.tag);
        fail('login',401);
      }
      if(closed(shop,now))fail('paused',403);
      user.fails=0;
      user.locked=0;
      const session=ticket(shop,fresh(32),now,member);
      await store.write(shop,found.tag);
      return {data:member?visible(shop,member):{...visible(shop),agent:await availability(store,shop,now)},session};
    }
    const [id,secret,extra]=cookie.split('.');
    if(!checkID(id)||!secret||!/^[A-F0-9]{64}$/.test(secret)||extra!==undefined)fail('expired',401);
    const found=await store.read(id);
    const shop=found?.record;
    const digest=hash(secret);
    const login=shop?.sessions.find(s=>s.until>now&&s.key===digest);
    if(!login||shop.id!==id)fail('expired',401);
    const member=login.member||'';
    const staff=shop.team?.find(t=>t.id===member);
    if(member&&!staff)fail('expired',401);
    if(member){
      if(!['list','logout','add','move','receipt','download','statusPreview'].includes(action))fail('restricted',403);
      if(['move','receipt','download','statusPreview'].includes(action)){
        const j=shop.jobs.find(j=>j.ref===body.ref);
        if(!j||!active(j)||body.method==='refunded'||(body.next==='cancelled'&&paid(j)))fail('restricted',403);
      }
    }
    const view=async()=>member?visible(shop,member):{...visible(shop),agent:await availability(store,shop,now)};
    if(closed(shop,now))fail('expired',401);
    if(body.id!==undefined&&body.id!==id)fail('changed',409);
    if(action==='list'){
      // Authorize before comparing revisions, including revoked staff accounts.
      if(body.watch===true){
        if(body.id!==id||body.asMember!==member)fail('expired',401);
        // Printer signals have a separate timestamp and do not change the queue.
        if(body.revision===shop.revision)return {data:member?{same:true}:{same:true,agent:await availability(store,shop,now)}};
      }
      return {data:await view()};
    }
    if(action==='statusPreview'){
      if(body.id!==id||body.asMember!==member)fail('expired',401);
      const job=shop.jobs.find(j=>j.ref===body.ref);
      if(!job||job.status!==body.status||job.created!==body.created)fail('changed',409);
      return {data:{ref:job.ref,status:job.status}};
    }
    if(body.id!==id)fail('changed',409);
    if(action==='logout'){
      shop.sessions=shop.sessions.filter(s=>s.key!==digest&&s.until>now);
      await store.write(shop,found.tag);
      return {data:{},session:''};
    }
    if(body.revision!==shop.revision)fail('changed',409);
    if(['testState','testStart','testCheck'].includes(action)){
      try{return {data:await sandbox(store,shop.id,action,now)};}
      catch(e){if(e instanceof ShopError)throw e;fail('testError',503);}
    }
    if(action==='paymentRule'){
      if(typeof body.strict!=='boolean')fail('details');
      shop.strict=body.strict;
    }else if(action==='teamAdd'){
      const name=typeof body.name==='string'?body.name.trim():'';
      if(!name||name.length>40||/[<>\x00-\x1f\x7f]/.test(name))fail('details');
      shop.team??=[];
      if(shop.team.some(t=>t.name.toLowerCase()===name.toLowerCase()))fail('takenName',409);
      const salt=fresh(16);
      const verifier=(await password(body.password,salt)).toString('hex');
      shop.team.push({name,id:fresh(4),salt,verifier,created:now});
    }else if(action==='teamRemove'){
      if(!shop.team?.some(t=>t.id===body.member))fail('changed',409);
      shop.team=shop.team.filter(t=>t.id!==body.member);
      shop.sessions=shop.sessions.filter(s=>s.member!==body.member);
    }else if(action==='add'){
      addJob(shop,body,now);
    }else if(action==='publish'){
      const {slug,rate,colorRate=shop.colorRate||0,duplexRate=shop.duplexRate||0,tagline=shop.tagline||'',theme=shop.theme||'blue',
        accepting=shop.accepting!==false,requireAgent=!!shop.requireAgent}=body;
      const {oddSingle=rules(shop).oddSingle,maxCopies=rules(shop).maxCopies,maxSides=rules(shop).maxSides}=body;
      if(typeof oddSingle!=='boolean'||!Number.isInteger(maxCopies)||maxCopies<1||maxCopies>3||
        !Number.isInteger(maxSides)||maxSides<1||maxSides>10)fail('details');
      if(colorRate!==0&&!rateOK(colorRate)||duplexRate!==0&&!rateOK(duplexRate)||typeof tagline!=='string'||tagline.length>90||
        /[<>\x00-\x1f\x7f]/.test(tagline)||!['blue','teal','plum','rust'].includes(theme)||
        typeof accepting!=='boolean'||typeof requireAgent!=='boolean')fail('details');
      if(!rateOK(rate)||!slugOK(slug)||shop.slug&&shop.slug!==slug)fail('details');
      if(!shop.slug){
        const id='_url_'+slug;
        const alias=await store.read(id);
        if(alias&&alias.record.shop!==shop.id)fail('taken',409);
        if(!alias)await store.write({id,shop:shop.id});
        shop.slug=slug;
      }
      Object.assign(shop,{rate,colorRate,duplexRate,oddSingle,maxCopies,maxSides,tagline:tagline.trim(),theme,accepting,requireAgent});
    }else if(action==='pair'||action==='unpair'){
      const code=fresh(32);
      shop.device=action==='pair'?{key:hash(code),until:now+8*3600000,agent:body.agent===true,release:body.agent===true&&body.release===true}:null;
      shop.revision++;
      await store.write(shop,found.tag);
      return {data:{...visible(shop),agent:await availability(store,shop,now),link:shop.device?shop.id+'.'+code:''}};
    }else if(action==='download'){
      const j=shop.jobs.find(j=>j.ref===body.ref);
      if(j?.strict)fail('held',409);
      if(!j?.fileKey||!active(j)||j.fileUntil<=now)fail('unknown',404);
      return {data:{file:await store.file(shop.id,j.fileKey)}};
    }else if(action==='receipt'){
      const j=shop.jobs.find(j=>j.ref===body.ref);
      if(j?.strict&&(j.status==='printing'||(j.fileUntil<=now&&!paid(j))))fail('held',409);
      if(!j||!(paid(j)?body.method==='refunded':!j.receipt&&j.status!=='cancelled'&&['cash','upi'].includes(body.method)))fail('changed',409);
      if(body.method==='refunded')j.refundedBy='Owner';
      else j.confirmedBy=staff?staff.name+' · '+staff.id:'Owner';
      j.receipt=body.method;j.updated=now;
    }else if(action==='move'){
      const job=shop.jobs.find(j=>j.ref===body.ref);
      if(job?.strict&&body.next==='printing')fail('held',409);
      if(!job || !transitions[job.status]?.includes(body.next))fail('changed',409);
      job.status=body.next;
      job.updated=now;
    }else fail('details');
    shop.revision++;
    await store.write(shop,found.tag);
    return {data:await view()};
  };
}

function addJob(shop,body,now){
  const {pages,copies,sides,color=false}=body;
  let q;
  try {q=shopQuote(pages,copies,sides,shop,color);}catch{fail('details');}
  const ref=body.ref||'PN-'+fresh(6);
  if(typeof ref!=='string'||!/^PN-[A-F0-9]{12}$/.test(ref))fail('details');
  if(shop.jobs.some(job=>job.ref===ref))fail('duplicate',409);
  // Retain all active jobs. Only older closed entries rotate out.
  if(shop.jobs.length>=500){
    const i=shop.jobs.findLastIndex(j=>!transitions[j.status].length && !(j.status==='cancelled'&&paid(j)));
    if(i<0)fail('full',409);
    shop.jobs.splice(i,1);
  }
  shop.jobs.unshift({ref,pages,copies,sides,color,sheets:q.sheets,amount:q.amount,created:now,updated:now,status:'waiting'});
  return shop.jobs[0];
}
