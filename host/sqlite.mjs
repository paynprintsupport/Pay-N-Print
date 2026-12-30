import {DatabaseSync} from 'node:sqlite';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
const ALLOWED=new Set(['onlyAtmAccounts','onlyAtmProvisionRequests','onlyAtmStations','onlyAtmJobs','onlyAtmRelayChunks']);
const ID=/^[a-zA-Z0-9_-]{1,180}$/;
// Private single-server database. All writes, reads and batches share one serialized connection.
export function sqliteStore(file) {
 if(file!==':memory:')mkdirSync(dirname(file),{recursive:true,mode:0o700});
 const db=new DatabaseSync(file);
 db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS documents(collection TEXT NOT NULL,id TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),PRIMARY KEY(collection,id)) WITHOUT ROWID;');
 const read=db.prepare('SELECT data FROM documents WHERE collection=? AND id=?'),
  create=db.prepare('INSERT INTO documents VALUES (?,?,?)'),
  write=db.prepare('INSERT INTO documents VALUES (?,?,?) ON CONFLICT(collection,id) DO UPDATE SET data=excluded.data'),
  del=db.prepare('DELETE FROM documents WHERE collection=? AND id=?');
 const branded=new WeakSet(); let tail=Promise.resolve();
 function enqueue(fn){const p=tail.then(fn);tail=p.catch(()=>{});return p}
 function refFor(collection,id){if(!ALLOWED.has(collection)||typeof id!=='string'||!ID.test(id))throw Error('Invalid document reference');
  const ref={collection,id,get:()=>enqueue(()=>snapshot(ref))};branded.add(ref);return Object.freeze(ref);}
 function validate(ref){if(!branded.has(ref))throw Error('Invalid reference');return ref}
 function snapshot(ref,mask){validate(ref);const r=read.get(ref.collection,ref.id);
  return {id:ref.id,exists:!!r,data(){if(!r)return undefined;const value=JSON.parse(r.data);return mask?Object.fromEntries(mask.filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]])):value}}}
 function mutate(stmt,ref,value){validate(ref);stmt.run(ref.collection,ref.id,JSON.stringify(value))}
 function transaction(fn){return enqueue(async()=>{db.exec('BEGIN IMMEDIATE');let open=true;
  const check=()=>{if(!open)throw Error('Transaction closed')};
  const tx={get:async r=>{check();return snapshot(r)},set:(r,v)=>{check();mutate(write,r,v)},create:(r,v)=>{check();mutate(create,r,v)},delete:r=>{check();validate(r);del.run(r.collection,r.id)}};
  try{const result=await fn(tx);db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}finally{open=false}
 })}
 function collection(name){if(!ALLOWED.has(name))throw Error('Unknown collection');
  function query(email=null,after='',count=51){return {
    where(field,op,value){if(name!=='onlyAtmAccounts'||field!=='shop.ownerEmail'||op!=='=='||typeof value!=='string')throw Error('Unsupported query');return query(value,after,count)},
    orderBy(field){if(field!=='__name__')throw Error('Unsupported order');return query(email,after,count)},
    startAfter(id){if(!ID.test(id))throw Error('Invalid cursor');return query(email,id,count)},
    limit(n){if(!Number.isSafeInteger(n)||n<1||n>100)throw Error('Invalid limit');return query(email,after,n)},
    get:()=>enqueue(()=>{const rows=email===null?db.prepare('SELECT id,data FROM documents WHERE collection=? AND id>? ORDER BY id LIMIT ?').all(name,after,count):
     db.prepare("SELECT id,data FROM documents WHERE collection=? AND id>? AND json_extract(data,'$.shop.ownerEmail')=? ORDER BY id LIMIT ?").all(name,after,email,count);
     return {docs:rows.map(r=>({id:r.id,exists:true,data:()=>JSON.parse(r.data)}))}})}}
  return {...query(),doc:id=>refFor(name,id)}
 }
 return {collection,runTransaction:transaction,
  getAll(...refs){let mask;if(!branded.has(refs.at(-1))){const options=refs.pop();mask=options?.fieldMask;if(!Array.isArray(mask)||mask.some(x=>typeof x!=='string'))throw Error('Invalid field mask')}
   return enqueue(()=>refs.map(r=>snapshot(r,mask)))},
  batch(){let refs=[],committed=false;return {delete:r=>{if(committed)throw Error('Batch closed');validate(r);refs.push(r)},commit:()=>{if(committed)throw Error('Batch closed');committed=true;return transaction(tx=>{for(const r of refs)tx.delete(r)})}}},
  close:()=>enqueue(()=>{db.close()})};
}
