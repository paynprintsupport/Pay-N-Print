import { randomUUID } from 'node:crypto';
import { quote } from './core.mjs';
import { KioskError } from './kiosk-service.mjs';
import { digest,equal,secret,sign,verifyToken } from './tokens.mjs';

const bad=(status,message)=>{throw new KioskError(status,message)};
const active=a=>a?.shop.active && a?.kiosk.active;
const id=v=>{if(typeof v!=='string'||!/^[a-f0-9-]{36}$/.test(v))bad(400,'Invalid identifier.');return v};
const authorized=(job,token,kioskId)=>{
  if (!job||job.kioskId!==kioskId||typeof token!=='string'||!equal(digest(token),job.accessHash))bad(404,'Order unavailable.');
};
const paired=(station,token)=>{
  if(typeof token!=='string'||!station.secretHash||!equal(digest(token),station.secretHash))bad(401,'Printer is not paired.');
};
const online=(s,now)=>s.ready && now-s.heartbeat<18000 && !s.hold;
const view=job=>({id:job.id,status:job.status,files:job.files?.map(({fileId,pages,copies,mode,name})=>({fileId,pages,copies,mode,name})),
  amountPaise:job.amountPaise ?? null,printedSheets:job.printedSheets??0,totalSheets:job.totalSheets??0, message:job.message??null,gatewayId:job.gatewayId??null});
const fileLimit=10, maxCopies=20;
export function createJobs({store,gateway,conversionOrigin,conversionKey,now=Date.now}) {
  if (!conversionKey||conversionKey.length<32||!conversionOrigin||new URL(conversionOrigin).protocol!=='https:')bad(503,'Document conversion is not configured.');
  const token=(claims,minutes)=>sign({...claims,exp:now()+minutes*60000},conversionKey);
  async function reconcile(job) {
    if(!['awaiting_payment','payment_expired'].includes(job.status)||!job.gatewayId)return job;
    const payment=await gateway.captured(job);
    return store.atomic(job.kioskId,job.id,({station,job:j})=>{
      if(!['awaiting_payment','payment_expired'].includes(j.status)||j.gatewayId!==job.gatewayId)return {value:j};
      if(payment){
        j.status='queued';j.paymentId=payment.id;j.paidAt=now();
        if(!station.pending.includes(j.id))station.pending.push(j.id);
        return {job:j,station,value:j};
      }
      if(j.status==='awaiting_payment'&&now()>j.checkoutUntil){
        j.status='payment_expired';station.pending=station.pending.filter(x=>x!==j.id);
        return {job:j,station,value:j};
      }
      return {value:j};
    });
  }
  return {
    async pair({kioskId,viewer}) {
      kioskId=id(kioskId);const machineSecret=secret();
      return store.atomic(kioskId,null,({account,station})=>{
        if(!account||(!viewer.admin&&account.shop.ownerEmail!==viewer.email))bad(404,'Shop unavailable.');
        if(station.current||station.hold)bad(409,'Resolve the current print job before pairing.');
        station.secretHash=digest(machineSecret);station.ready=false;station.heartbeat=0;
        return {station,value:{kioskId,machineSecret}};
      });
    },
    async create({kioskId,count}) {
      kioskId=id(kioskId);
      if(!Number.isInteger(count)||count<1||count>fileLimit)bad(400,'Choose 1–10 files.');
      const jobId=randomUUID(),accessToken=secret(),slots=Array.from({length:count},()=>randomUUID());
      const job={id:jobId,kioskId,accessHash:digest(accessToken),status:'uploading',slots,createdAt:now(),uploadUntil:now()+45*60000};
      await store.atomic(kioskId,jobId,({account,station})=>{
        if(!active(account))bad(404,'Kiosk unavailable.');
        const bucket=Math.floor(now()/60000);
        if(station.uploadBucket!==bucket){station.uploadBucket=bucket;station.uploadCount=0;}
        if(station.uploadCount+count>100)bad(429,'Kiosk upload limit reached. Please wait a minute.');
        station.uploadCount+=count;
        return {job,station,value:null};
      });
      return {id:jobId,accessToken,uploadUrl:new URL('/convert',conversionOrigin).href,
        uploads:slots.map(fileId=>({fileId,ticket:token({type:'upload',jobId,fileId},45)}))};
    },
    async quote({kioskId,jobId,accessToken,files}) {
      kioskId=id(kioskId);jobId=id(jobId);
      return store.atomic(kioskId,jobId,({account,job})=>{
        authorized(job,accessToken,kioskId);
        if(job.status!=='uploading'||now()>job.uploadUntil)bad(409,'Start a new upload.');
        if(!active(account))bad(404,'Kiosk unavailable.');
        if(!Array.isArray(files)||files.length!==job.slots.length)bad(400,'All files must be converted.');
        const seen=new Set();
        const verified=files.map(f=>{
          let p;
          try{p=verifyToken(f.proof,conversionKey,'proof',now());}catch{bad(400,'File conversion is invalid or expired.');}
          if(p.jobId!==jobId||!job.slots.includes(p.fileId)||seen.has(p.fileId)||!Number.isInteger(p.pages)||p.pages<1||p.pages>50||!/^[a-f0-9]{64}$/.test(p.sha256)||typeof p.name!=='string')bad(400,'Invalid converted file.');
          seen.add(p.fileId);
          if(!Number.isInteger(f.copies)||f.copies<1||f.copies>maxCopies)bad(400,'Choose 1–20 copies.');
          return {fileId:p.fileId,name:p.name.slice(0,150),sha256:p.sha256,pages:p.pages,copies:f.copies,mode:f.mode};
        });
        let price;try{price=quote(verified,account.kiosk.ratesPaise);}catch{bad(400,'Invalid print options or rate unavailable.');}
        job.files=verified;job.amountPaise=price.amountPaise;job.totalSheets=verified.reduce((a,f)=>a+f.pages*f.copies,0);
        job.status='quoted';job.quoteUntil=now()+30*60000;
        return {job,value:view(job)};
      });
    },
    async checkout({kioskId,jobId,accessToken}) {
      kioskId=id(kioskId);jobId=id(jobId);
      const reservation=await store.atomic(kioskId,jobId,({account,station,job})=>{
        authorized(job,accessToken,kioskId);
        if(job.gatewayId&&job.status==='awaiting_payment')return {value:{job,reuse:true}};
        if(job.status!=='quoted'||now()>job.quoteUntil)bad(409,'Order not ready for payment.');
        if(!active(account)||!online(station,now()))bad(409,'Printer is not ready. Please wait.');
        if(job.files.some(f=>f.mode==='colour')&&!station.colour)bad(409,'Colour printer is unavailable.');
        if(station.pending.length>=100)bad(409,'Printer is busy. Please try later.');
        job.status='payment_creating';job.checkoutUntil=now()+30*60000;station.pending.push(jobId);
        return {job,station,value:{job,reuse:false}};
      });
      let job=reservation.job;
      if(!reservation.reuse){
        // No automatic retry of an ambiguous external order creation. No checkout is exposed until persisted.
        try{
          const gatewayId=await gateway.create(job.amountPaise,jobId);
          job=await store.atomic(kioskId,jobId,({job:j})=>{
            if(j.status!=='payment_creating')bad(409,'Payment order changed.');
            j.gatewayId=gatewayId;j.status='awaiting_payment';return {job:j,value:j};
          });
        }catch{
          await store.atomic(kioskId,jobId,({station,job:j})=>{
            if(j.status==='payment_creating'){j.status='payment_review';station.pending=station.pending.filter(x=>x!==jobId);}
            return {job:j,station,value:null};
          });
          bad(502,'Payment order could not be opened. No payment was requested. Start again.');
        }
      }
      return {...view(job),keyId:gateway.keyId};
    },
    async state({kioskId,jobId,accessToken,callback}) {
      kioskId=id(kioskId);jobId=id(jobId);
      let job=await store.read(jobId);authorized(job,accessToken,kioskId);
      if(callback&&!gateway.verifyCallback(job,callback))bad(400,'Payment signature invalid.');
      if(['awaiting_payment','payment_expired'].includes(job.status)){try{job=await reconcile(job);}catch{/* keep payment pending until gateway is reachable */}}
      return view(job);
    },
    async webhook({jobId,gatewayId}) {
      jobId=id(jobId);
      const job=await store.read(jobId);
      if(!job||job.gatewayId!==gatewayId)return {accepted:false};
      const updated=await reconcile(job);
      if(['awaiting_payment','payment_expired'].includes(updated.status))bad(503,'Payment has not settled yet.');
      return {accepted:true};
    },
    async poll({kioskId,machineSecret,ready,colour}) {
      kioskId=id(kioskId);
      if(typeof ready!=='boolean'||typeof colour!=='boolean')bad(400,'Invalid printer status.');
      const station=await store.atomic(kioskId,null,({station})=>{
        paired(station,machineSecret);station.ready=ready;station.colour=colour;station.heartbeat=now();
        return {station,value:station};
      });
      // Reconcile even without a customer browser; rotate through pending checkout records.
      let pending=station.pending;
      const offset=Math.floor(now()/5000)%Math.max(1,pending.length);
      await Promise.allSettled(pending.slice(offset).concat(pending.slice(0,offset)).slice(0,5).map(async jobId=>{
        const job=await store.read(jobId);
        if(job?.status==='awaiting_payment')await reconcile(job);
        else if(job?.status==='payment_creating'&&now()>job.checkoutUntil)await store.atomic(kioskId,jobId,({station:s,job:j})=>{if(j.status!=='payment_creating')return {value:null};j.status='payment_review';s.pending=s.pending.filter(x=>x!==jobId);return {station:s,job:j,value:null};});
      }));
      if(station.current){const j=await store.read(station.current);return {held:{id:j.id,claimId:j.claimId,printedSheets:j.printedSheets}};}
      if(!ready||station.hold)return {};
      for(const jobId of pending){
        const job=await store.read(jobId);
        if(job?.status!=='queued')continue;
        const claimed=await store.atomic(kioskId,jobId,({account,station:s,job:j})=>{
          paired(s,machineSecret);
          if(!active(account)||!online(s,now())||s.current||j.status!=='queued'||(j.files.some(f=>f.mode==='colour')&&!s.colour))return {value:null};
          s.current=j.id;j.status='printing';j.claimedAt=now();j.claimId=randomUUID();j.printedSheets=0;
          return {station:s,job:j,value:j};
        });
        if(claimed)return {job:{id:claimed.id,claimId:claimed.claimId,totalSheets:claimed.totalSheets,files:claimed.files.map(f=>({...f,
          url:new URL('/pdf/'+f.fileId,conversionOrigin).href,downloadToken:token({type:'download',jobId:claimed.id,fileId:f.fileId,sha256:f.sha256},60),deleteToken:token({type:'delete',jobId:claimed.id,fileId:f.fileId,sha256:f.sha256},1440)}))}};
      }
      return {};
    },
    async event({kioskId,jobId,machineSecret,claimId,status,printedSheets,message}) {
      kioskId=id(kioskId);jobId=id(jobId);
      return store.atomic(kioskId,jobId,({station,job})=>{
        paired(station,machineSecret);
        if(!job||job.kioskId!==kioskId||job.claimId!==claimId)bad(404,'Job unavailable.');
        if(job.status==='completed'||job.status==='print_review')return {value:view(job)};
        if(station.current!==jobId||job.status!=='printing')bad(409,'Job is not assigned.');
        const n=printedSheets;
        if(!Number.isInteger(n)||n<job.printedSheets||n>job.totalSheets||!['printing','completed','print_review'].includes(status))bad(400,'Invalid print progress.');
        if(status==='completed'&&n!==job.totalSheets)bad(400,'All sheets must be accounted for.');
        job.printedSheets=n;job.status=status;job.message=typeof message==='string'?message.slice(0,200):null;
        if(status!=='printing'){station.current=null;station.pending=station.pending.filter(x=>x!==jobId);if(status==='print_review'){station.hold=jobId;station.ready=false;}}
        return {station,job,value:view(job)};
      });
    },
    async release({kioskId,viewer}) {
      kioskId=id(kioskId);return store.atomic(kioskId,null,({account,station})=>{
        if(!account||(!viewer.admin&&account.shop.ownerEmail!==viewer.email))bad(404,'Shop unavailable.');
        if(station.current)bad(409,'Printer has an active job.');
        // Owner acknowledges a manual investigation; never re-dispatch an uncertain paid job.
        station.hold=null;station.ready=false;return {station,value:{released:true}};
      });
    },
    async stationStatus({kioskId,viewer}) {
      kioskId=id(kioskId);return store.atomic(kioskId,null,({account,station})=>{
        if(!account||(!viewer.admin&&account.shop.ownerEmail!==viewer.email))bad(404,'Shop unavailable.');
        return {value:{paired:!!station.secretHash,online:online(station,now()),current:station.current,hold:station.hold,pending:station.pending.length}};
      });
    }
  };
}
