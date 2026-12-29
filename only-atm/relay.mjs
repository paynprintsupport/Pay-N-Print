import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {KioskError} from './kiosk-service.mjs';

export const CHUNK_BYTES=512*1024;
export const MAX_FILE_BYTES=10*1024*1024;
export const MAX_ORDER_BYTES=25*1024*1024;
const allowed=new Set(['pdf','doc','docx','xls','xlsx','ppt','pptx','odt','ods','odp','rtf','txt','csv','jpg','jpeg','png','bmp','tif','tiff','webp','gif']);
export function fileMetadata(files,slots){
  if(!Array.isArray(files)||files.length!==slots.length)throw new KioskError(400,'File metadata is required.');
  let total=0;
  const list=files.map((f,i)=>{
    if(typeof f?.name!=='string'||f.name.length>150||!allowed.has(f.name.split('.').at(-1).toLowerCase())||!Number.isInteger(f.size)||f.size<1||f.size>MAX_FILE_BYTES)throw new KioskError(400,'Unsupported file or file exceeds 10 MB.');
    total+=f.size;
    return {fileId:slots[i],name:f.name.split(/[\\/]/).at(-1),size:f.size,chunks:Math.ceil(f.size/CHUNK_BYTES)};
  });
  if(total>MAX_ORDER_BYTES)throw new KioskError(400,'Total upload exceeds 25 MB.');
  return list;
}
const hash=b=>createHash('sha256').update(b).digest('hex');
const aad=(jobId,fileId,index)=>Buffer.from(jobId+'|'+fileId+'|'+index);
export function encodeChunk(key,jobId,fileId,index,bytes){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(jobId,fileId,index));
  const ciphertext=Buffer.concat([cipher.update(bytes),cipher.final()]);
  return {size:bytes.length,sha256:hash(bytes),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),ciphertext:ciphertext.toString('base64')};
}
export function decodeChunk(key,jobId,fileId,index,record){
  const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(record.iv,'base64'));decipher.setAAD(aad(jobId,fileId,index));
  decipher.setAuthTag(Buffer.from(record.tag,'base64'));
  const bytes=Buffer.concat([decipher.update(Buffer.from(record.ciphertext,'base64')),decipher.final()]);
  if(bytes.length!==record.size||hash(bytes)!==record.sha256)throw Error('Chunk integrity failed');
  return bytes;
}
export function expectedSize(file,index){
  if(!Number.isInteger(index)||index<0||index>=file.chunks)throw new KioskError(400,'Invalid chunk index.');
  return Math.min(CHUNK_BYTES,file.size-index*CHUNK_BYTES);
}
export function decodeUpload(data,expected){
  if(typeof data!=='string'||data.length!==Math.ceil(expected/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(data))throw new KioskError(400,'Invalid upload chunk.');
  const bytes=Buffer.from(data,'base64');
  if(bytes.length!==expected||bytes.toString('base64')!==data)throw new KioskError(400,'Invalid upload size.');
  return bytes;
}
export function relayStore(db,rawKey){
  if(typeof rawKey!=='string'||!/^[0-9a-f]{64}$/.test(rawKey))throw new KioskError(503,'Private relay encryption is not configured.');
  const key=Buffer.from(rawKey,'hex'),collection=db.collection('onlyAtmRelayChunks');
  const ref=(jobId,fileId,index)=>collection.doc(jobId+'_'+fileId+'_'+index);
  const refs=job=>job.inputFiles.flatMap(f=>Array.from({length:f.chunks},(_,index)=>ref(job.id,f.fileId,index)));
  return {
    async put(jobId,file,index,bytes){
      const r=ref(jobId,file.fileId,index),record=encodeChunk(key,jobId,file.fileId,index,bytes);
      return db.runTransaction(async tx=>{
        const job=(await tx.get(db.collection('onlyAtmJobs').doc(jobId))).data();
        if(!job||job.transport!=='relay'||job.status!=='uploading'||Date.now()>job.uploadUntil)throw new KioskError(409,'Upload closed.');
        const old=(await tx.get(r)).data();
        if(old){if(old.sha256!==record.sha256||old.size!==record.size)throw new KioskError(409,'Chunk already exists with different data.');return;}
        tx.create(r,record);
      });
    },
    async verify(job){
      // Fetch only size metadata, not ciphertext.
      const rr=refs(job);const snapshots=await db.getAll(...rr,{fieldMask:['size']});
      const expected=job.inputFiles.flatMap(f=>Array.from({length:f.chunks},(_,i)=>expectedSize(f,i)));
      return snapshots.length===expected.length&&snapshots.every((s,i)=>s.exists&&s.data()?.size===expected[i]);
    },
    async get(jobId,file,index){
      const record=(await ref(jobId,file.fileId,index).get()).data();
      if(!record)throw new KioskError(404,'Upload chunk unavailable.');
      const value=decodeChunk(key,jobId,file.fileId,index,record);
      if(value.length!==expectedSize(file,index))throw new KioskError(409,'Upload size changed.');
      return value;
    },
    async remove(job){
      const batch=db.batch();for(const r of refs(job))batch.delete(r);await batch.commit();
    }
  };
}
