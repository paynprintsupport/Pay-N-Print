import { randomUUID } from 'node:crypto';
import { quote } from './core.mjs';
import { KioskError } from './kiosk-service.mjs';
import { digest,equal,secret,sign,verifyToken } from './tokens.mjs';
import { CHUNK_BYTES,MAX_FILE_BYTES,MAX_ORDER_BYTES,fileMetadata,expectedSize,decodeUpload } from './relay.mjs';

const bad=(status,message)=>{throw new KioskError(status,message)};
const active=a=>a?.shop.active && a?.kiosk.active;
const id=v=>{if(typeof v!=='string'||!/^[a-f0-9-]{36}$/.test(v))bad(400,'Invalid identifier.');return v};
const authorized=(job,token,kioskId)=>{
  if (!job||job.kioskId!==kioskId||typeof token!=='string'||!equal(digest(token),job.accessHash))bad(404,'Order unavailable.');
};
const paired=(station,token)=>{
  if(typeof token!=='string'||!station?.secretHash||!equal(digest(token),station.secretHash))bad(401,'Printer is not paired.');
};
const online=(s,now)=>{const age=now-s?.heartbeat;return s?.ready===true&&Number.isFinite(age)&&age>=0&&age<45000&&!s.hold;};
const view=job=>({id:job.id,status:job.status,files:job.files?.map(({fileId,pages,copies,mode,name})=>({fileId,pages,copies,mode,name})),
  amountPaise:job.amountPaise ?? null,printedSheets:job.printedSheets??0,totalSheets:job.totalSheets??0, message:job.message??null,gatewayId:job.gatewayId??null,converted:job.status==='prepared'?job.converted?.map(({fileId,name,pages})=>({fileId,name,pages})):null});
const fileLimit=10, maxCopies=20;
export function createJobs({store,gateway,conversionOrigin,conversionKey,relay,now=Date.now}) {
  if (!relay&&(!conversionKey||conversionKey.length<32||!conversionOrigin||new URL(conversionOrigin).protocol!=='https:'))bad(503,'Document conversion is not configured.');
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
        j.status='payment_expired';station.pending=station.pending.filter(x=>x!==j.id);station.relayJobs=(station.relayJobs??[]).filter(x=>x!==j.id);
        return {job:j,station,value:j};
      }
      return {value:j};
    });
  }
  return {
    async probe({kioskId,machineSecret}) {
      kioskId=id(kioskId);const station=await store.station(kioskId);
      paired(station,machineSecret);
      return {paired:true,pilot:true,version:'2.3.4-agent-gateway'};
    },
    async pair({kioskId,viewer}) {
      kioskId=id(kioskId);const machineSecret=secret();
      return store.atomic(kioskId,null,({account,station})=>{
        if(!account||(!viewer.admin&&account.shop.ownerEmail!==viewer.email))bad(404,'Shop unavailable.');
        if(station.current||station.hold||station.prepareCurrent||station.relayJobs?.length||station.pending.length)bad(409,'Resolve the current print job before pairing.');
        station.secretHash=digest(machineSecret);station.ready=false;station.relayReady=false;station.colour=false;station.heartbeat=0;
        return {station,value:{kioskId,machineSecret}};
      });
    },
    async create({kioskId,count,inputFiles}) {
      kioskId=id(kioskId);
      if(!Number.isInteger(count)||count<1||count>fileLimit)bad(400,'Choose 1–10 files.');
      const jobId=randomUUID(),accessToken=secret(),slots=Array.from({length:count},()=>randomUUID());
      const job={id:jobId,kioskId,accessHash:digest(accessToken),status:'uploading',slots,createdAt:now(),uploadUntil:now()+45*60000};
      if(relay){job.transport='relay';job.inputFiles=fileMetadata(inputFiles,slots);}
      await store.atomic(kioskId,jobId,({account,station})=>{
        if(!active(account))bad(404,'Kiosk unavailable.');
        if(relay){
          if(!online(station,now())||!station.relayReady)bad(409,'Printer and document converter must be online.');
          station.relayJobs??=[];if(station.relayJobs.length>=4)bad(429,'Station has four unfinished uploads. Please wait.');
          station.relayJobs.push(jobId);
        }
        const bucket=Math.floor(now()/60000);
        if(station.uploadBucket!==bucket){station.uploadBucket=bucket;station.uploadCount=0;}
        if(station.uploadCount+count>100)bad(429,'Kiosk upload limit reached. Please wait a minute.');
        station.uploadCount+=count;
        return {job,station,value:null};
      });
      if(relay)return {id:jobId,accessToken,transport:'relay',chunkBytes:CHUNK_BYTES,maxFileBytes:MAX_FILE_BYTES,maxOrderBytes:MAX_ORDER_BYTES,uploads:job.inputFiles};
      return {id:jobId,accessToken,uploadUrl:new URL('/convert',conversionOrigin).href,
        uploads:slots.map(fileId=>({fileId,ticket:token({type:'upload',jobId,fileId},45)}))};
    },
    async quote({kioskId,jobId,accessToken,files}) {
      kioskId=id(kioskId);jobId=id(jobId);
      return store.atomic(kioskId,jobId,({account,job})=>{
        authorized(job,accessToken,kioskId);
        if(job.transport==='relay'?(job.status!=='prepared'||now()>job.preparedUntil):(job.status!=='uploading'||now()>job.uploadUntil))bad(409,'Start a new upload.');
        if(!active(account))bad(404,'Kiosk unavailable.');
        if(!Array.isArray(files)||files.length!==job.slots.length)bad(400,'All files must be converted.');
        const seen=new Set();
        const verified=files.map(f=>{
          let p;
          if(job.transport==='relay'){
            const c=job.converted?.find(x=>x.fileId===f.fileId);
            if(c)p={...c,jobId};
          }else try{p=verifyToken(f.proof,conversionKey,'proof',now());}catch{bad(400,'File conversion is invalid or expired.');}
          if(!p)bad(400,'Converted file unavailable.');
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
      if(gateway.configured===false)bad(503,'Online payment is not configured.');
      const reservation=await store.atomic(kioskId,jobId,({account,station,job})=>{
        authorized(job,accessToken,kioskId);
        const reuse=Boolean(job.gatewayId&&job.status==='awaiting_payment'&&now()<=job.checkoutUntil);
        if(!reuse&&(job.status!=='quoted'||now()>job.quoteUntil))bad(409,'Order not ready for payment.');
        // Even re-opening an existing checkout must not invite payment when this printer is offline.
        if(!active(account)||!online(station,now())||(job.transport==='relay'&&!station.relayReady))bad(409,'Printer is not ready. Please wait.');
        if(job.files.some(f=>f.mode==='colour')&&!station.colour)bad(409,'Colour printer is unavailable.');
        if(reuse)return {value:{job,reuse:true}};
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
            if(j.status==='payment_creating'){j.status='payment_review';station.pending=station.pending.filter(x=>x!==jobId);station.relayJobs=(station.relayJobs??[]).filter(x=>x!==jobId);}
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
    async poll({kioskId,machineSecret,ready,colour,relayReady=false}) {
      kioskId=id(kioskId);
      if(typeof ready!=='boolean'||typeof colour!=='boolean')bad(400,'Invalid printer status.');
      const station=await store.atomic(kioskId,null,({station})=>{
        paired(station,machineSecret);station.ready=ready;station.colour=colour;station.relayReady=relayReady===true;station.heartbeat=now();
        return {station,value:station};
      });
      // Reconcile even without a customer browser; rotate through pending checkout records.
      let pending=station.pending;
      const offset=Math.floor(now()/5000)%Math.max(1,pending.length);
      await Promise.allSettled(pending.slice(offset).concat(pending.slice(0,offset)).slice(0,5).map(async jobId=>{
        const job=await store.read(jobId);
        if(job?.status==='awaiting_payment')await reconcile(job);
        else if(job?.status==='payment_creating'&&now()>job.checkoutUntil)await store.atomic(kioskId,jobId,({station:s,job:j})=>{if(j.status!=='payment_creating')return {value:null};j.status='payment_review';s.pending=s.pending.filter(x=>x!==jobId);s.relayJobs=(s.relayJobs??[]).filter(x=>x!==jobId);return {station:s,job:j,value:null};});
      }));
      // Prune abandoned encrypted uploads when a station reconnects; never discard paid files.
      if(relay)for(const jobId of (station.relayJobs??[])){
        const j=await store.read(jobId);
        if(j?.cleanupPending===true&&j.status!=='conversion_failed'){try{await relay.remove(j);await store.atomic(kioskId,jobId,({job})=>{job.cleanupPending=false;return {job,value:null};});}catch{}}
        if(j&&((j.status==='uploading'&&now()>j.uploadUntil)||(j.status==='processing'&&now()>j.uploadUntil+15*60000)||(j.status==='prepared'&&now()>j.preparedUntil)||(j.status==='quoted'&&now()>j.quoteUntil)||j.status==='conversion_failed')){
          const disposed=await store.atomic(kioskId,jobId,({station:s,job:x})=>{
            if(!['uploading','processing','prepared','quoted','conversion_failed'].includes(x.status))return {value:false};
            x.status='conversion_failed';x.message='Upload expired or conversion failed.';x.cleanupPending=true;
            if(s.prepareCurrent===jobId)s.prepareCurrent=null;
            return {station:s,job:x,value:true};
          });
          if(disposed)try{await relay.remove(j);await store.atomic(kioskId,jobId,({station:s,job:x})=>{x.cleanupPending=false;s.relayJobs=(s.relayJobs??[]).filter(y=>y!==jobId);return {station:s,job:x,value:null};});}catch{}
        }
      }
      if(station.current){const j=await store.read(station.current);return {held:{id:j.id,claimId:j.claimId,printedSheets:j.printedSheets}};}
      if(!ready||station.hold)return {};
      for(const jobId of pending){
        const job=await store.read(jobId);
        if(job?.status!=='queued')continue;
        const claimed=await store.atomic(kioskId,jobId,({account,station:s,job:j})=>{
          paired(s,machineSecret);
          if(!active(account)||!online(s,now())||s.current||s.prepareCurrent||j.status!=='queued'||(j.files.some(f=>f.mode==='colour')&&!s.colour))return {value:null};
          s.current=j.id;j.status='printing';j.claimedAt=now();j.claimId=randomUUID();j.printedSheets=0;
          return {station:s,job:j,value:j};
        });
        if(claimed&&claimed.transport==='relay')return {job:{id:claimed.id,claimId:claimed.claimId,transport:'relay',totalSheets:claimed.totalSheets,files:claimed.files}};
        if(claimed)return {job:{id:claimed.id,claimId:claimed.claimId,totalSheets:claimed.totalSheets,files:claimed.files.map(f=>({...f,
          url:new URL('/pdf/'+f.fileId,conversionOrigin).href,downloadToken:token({type:'download',jobId:claimed.id,fileId:f.fileId,sha256:f.sha256},60),deleteToken:token({type:'delete',jobId:claimed.id,fileId:f.fileId,sha256:f.sha256},1440)}))}};
      }
      if(relay&&relayReady){
        const s=await store.station(kioskId);
        // Conversion is safe to resume: it never prints or triggers a charge.
        const possible=s.prepareCurrent?[s.prepareCurrent]:(s.relayJobs??[]);
        for(const jobId of possible){
          const j=await store.read(jobId);if(j?.status!=='processing')continue;
          const claimed=await store.atomic(kioskId,jobId,({account,station:a,job:x})=>{
            paired(a,machineSecret);
            if(!active(account)||a.current||!a.relayReady||x.status!=='processing'||(a.prepareCurrent&&a.prepareCurrent!==jobId))return {value:null};
            a.prepareCurrent=jobId;x.prepareClaim??=randomUUID();
            return {station:a,job:x,value:x};
          });
          if(claimed)return {prepare:{id:claimed.id,claimId:claimed.prepareClaim,files:claimed.inputFiles}};
        }
      }
      return {};
    },
    async cancel({kioskId,jobId,accessToken}){
      kioskId=id(kioskId);jobId=id(jobId);
      return store.atomic(kioskId,jobId,({station,job})=>{
        authorized(job,accessToken,kioskId);
        if(!['uploading','processing','prepared','quoted','conversion_failed'].includes(job.status))bad(409,'Payment has already started.');
        if(station.prepareCurrent===jobId)station.prepareCurrent=null;
        job.status='conversion_failed';job.message='Cancelled before payment.';job.cleanupPending=job.transport==='relay';
        return {station,job,value:view(job)};
      });
    },
    async relayChunk({kioskId,jobId,accessToken,fileId,index,data}){
      if(!relay)bad(404,'Relay unavailable.');
      kioskId=id(kioskId);jobId=id(jobId);fileId=id(fileId);
      const job=await store.read(jobId);authorized(job,accessToken,kioskId);
      if(job.transport!=='relay'||job.status!=='uploading'||now()>job.uploadUntil)bad(409,'Upload closed.');
      const file=job.inputFiles.find(f=>f.fileId===fileId);if(!file)bad(404,'File unavailable.');
      const value=decodeUpload(data,expectedSize(file,index));
      await relay.put(jobId,file,index,value);
      return {accepted:true};
    },
    async relayFinish({kioskId,jobId,accessToken}){
      if(!relay)bad(404,'Relay unavailable.');
      kioskId=id(kioskId);jobId=id(jobId);
      const job=await store.read(jobId);authorized(job,accessToken,kioskId);
      if(job.status==='processing'||job.status==='prepared')return view(job);
      if(job.transport!=='relay'||job.status!=='uploading'||now()>job.uploadUntil)bad(409,'Upload closed.');
      if(!await relay.verify(job))bad(409,'Some upload chunks are missing.');
      return store.atomic(kioskId,jobId,({account,job:j})=>{
        authorized(j,accessToken,kioskId);if(!active(account)||j.status!=='uploading')bad(409,'Upload unavailable.');
        j.status='processing';return {job:j,value:view(j)};
      });
    },
    async relayRead({kioskId,jobId,machineSecret,claimId,fileId,index}){
      if(!relay)bad(404,'Relay unavailable.');
      kioskId=id(kioskId);jobId=id(jobId);fileId=id(fileId);
      const station=await store.station(kioskId);paired(station,machineSecret);
      const job=await store.read(jobId);
      if(!job||job.kioskId!==kioskId||job.status!=='processing'||station.prepareCurrent!==jobId||job.prepareClaim!==claimId)bad(404,'Preparation not assigned.');
      const file=job.inputFiles.find(f=>f.fileId===fileId);if(!file)bad(404,'File unavailable.');
      const data=await relay.get(jobId,file,index);return {data:data.toString('base64')};
    },
    async relayResult({kioskId,jobId,machineSecret,claimId,files,error}){
      if(!relay)bad(404,'Relay unavailable.');
      kioskId=id(kioskId);jobId=id(jobId);
      const result=await store.atomic(kioskId,jobId,({station,job})=>{
        paired(station,machineSecret);
        if(!job||job.kioskId!==kioskId||job.prepareClaim!==claimId)bad(404,'Preparation unavailable.');
        if(job.status==='prepared'||job.status==='conversion_failed')return {value:job};
        if(station.prepareCurrent!==jobId||job.status!=='processing')bad(409,'Preparation not assigned.');
        if(error){
          job.status='conversion_failed';job.message='Document conversion failed. No payment was requested.';
        }else{
          if(!Array.isArray(files)||files.length!==job.slots.length)bad(400,'All documents must be converted.');
          const seen=new Set();
          job.converted=files.map(x=>{
            if(!job.slots.includes(x.fileId)||seen.has(x.fileId)||!Number.isInteger(x.pages)||x.pages<1||x.pages>50||!(/^[a-f0-9]{64}$/.test(x.sha256)))bad(400,'Invalid conversion result.');
            seen.add(x.fileId);return {fileId:x.fileId,name:job.inputFiles.find(f=>f.fileId===x.fileId).name,pages:x.pages,sha256:x.sha256};
          });
          job.status='prepared';job.preparedUntil=now()+30*60000;
        }
        station.prepareCurrent=null;job.cleanupPending=true;
        return {station,job,value:job};
      });
      try{
        await relay.remove(result);
        await store.atomic(kioskId,jobId,({job,station})=>{
          job.cleanupPending=false;if(job.status==='conversion_failed')station.relayJobs=(station.relayJobs??[]).filter(y=>y!==jobId);
          return {job,station,value:null};
        });
      }catch{/* encrypted leftovers remain flagged for cleanup */}
      return view(result);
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
        if(status!=='printing'){station.current=null;station.pending=station.pending.filter(x=>x!==jobId);if(status==='completed')station.relayJobs=(station.relayJobs??[]).filter(x=>x!==jobId);if(status==='print_review'){station.hold=jobId;station.ready=false;}}
        return {station,job,value:view(job)};
      });
    },
    async release({kioskId,viewer}) {
      kioskId=id(kioskId);return store.atomic(kioskId,null,({account,station})=>{
        if(!account||(!viewer.admin&&account.shop.ownerEmail!==viewer.email))bad(404,'Shop unavailable.');
        if(station.current)bad(409,'Printer has an active job.');
        // Owner acknowledges a manual investigation; never re-dispatch an uncertain paid job.
        station.relayJobs=(station.relayJobs??[]).filter(x=>x!==station.hold);station.hold=null;station.ready=false;return {station,value:{released:true}};
      });
    },
    async stationStatus({kioskId,viewer}) {
      kioskId=id(kioskId);return store.atomic(kioskId,null,({account,station})=>{
        if(!account||(!viewer.admin&&account.shop.ownerEmail!==viewer.email))bad(404,'Shop unavailable.');
        return {value:{paired:!!station.secretHash,online:online(station,now()),heartbeatFresh:!!station.secretHash&&now()-station.heartbeat>=0&&now()-station.heartbeat<45000,current:station.current,hold:station.hold,pending:station.pending.length,relayReady:!!station.secretHash&&now()-station.heartbeat>=0&&now()-station.heartbeat<45000&&station.relayReady===true,preparing:station.relayJobs?.length??0}};
      });
    }
  };
}
