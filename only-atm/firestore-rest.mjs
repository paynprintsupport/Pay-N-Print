// Minimal Firestore Native REST adapter for server-only Firebase ID tokens.
// All requests honor Firestore Security Rules. No IAM service account is used.
const allowed=new Set(['onlyAtmAccounts','onlyAtmProvisionRequests','onlyAtmStations','onlyAtmJobs','onlyAtmRelayChunks']);
function fields(obj){return Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,encodeValue(v)]));}
export function encodeValue(v){
  if(v===null)return {nullValue:null};
  if(typeof v==='boolean')return {booleanValue:v};
  if(typeof v==='string')return {stringValue:v};
  if(typeof v==='number'&&Number.isFinite(v))return Number.isSafeInteger(v)?{integerValue:String(v)}:{doubleValue:v};
  if(Array.isArray(v))return {arrayValue:{values:v.map(encodeValue)}};
  if(v&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype)return {mapValue:{fields:fields(v)}};
  throw Error('Unsupported Firestore value.');
}
export function decodeValue(v){
  if('nullValue'in v)return null;
  if('booleanValue'in v)return v.booleanValue;
  if('stringValue'in v)return v.stringValue;
  if('integerValue'in v){const n=Number(v.integerValue);if(!Number.isSafeInteger(n))throw Error('Unsafe Firestore integer.');return n;}
  if('doubleValue'in v)return v.doubleValue;
  if('arrayValue'in v)return (v.arrayValue.values??[]).map(decodeValue);
  if('mapValue'in v)return unpack(v.mapValue.fields);
  if('timestampValue'in v)return v.timestampValue;
  throw Error('Unsupported Firestore response.');
}
const unpack=f=>Object.fromEntries(Object.entries(f??{}).map(([k,v])=>[k,decodeValue(v)]));
const snap=(doc,id)=>({exists:!!doc,id,updateTime:doc?.updateTime,data:()=>doc?unpack(doc.fields):undefined});
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,150}$/.test(id);
const delay=ms=>new Promise(r=>setTimeout(r,ms));
export function firestoreRest({projectId,databaseId='(default)',token,fetchImpl=fetch}){
  if(!/^[a-z][a-z0-9-]{1,62}$/.test(projectId)||!/^\(default\)$|^[a-z][a-z0-9-]{0,62}$/.test(databaseId))throw Error('Invalid Firestore config.');
  const resource='projects/'+projectId+'/databases/'+databaseId+'/documents';
  const url='https://firestore.googleapis.com/v1/'+resource;
  async function req(path,method='GET',body,allowMissing=false){
    const r=await fetchImpl(url+path,{method,headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},
      ...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
    if(allowMissing&&r.status===404)return null;
    const value=await r.json();
    if(!r.ok){const e=Error('Firestore request failed.');e.code=value.error?.status??'UNKNOWN';e.httpStatus=r.status;throw e;}
    return value;
  }
  const makeRef=(col,id)=>{
    if(!validId(id))throw Error('Invalid document ID.');
    const ref={id,name:resource+'/'+col+'/'+id,get:async()=> (await batchRead([ref]))[0]};return ref;
  };
  async function batchRead(refs,transaction,fieldMask){
    if(!refs.length)return [];
    const responses=await req(':batchGet','POST',{documents:refs.map(r=>r.name),...(transaction?{transaction}:{}),...(fieldMask?{mask:{fieldPaths:fieldMask}}:{})});
    if(!Array.isArray(responses))throw Error('Unexpected Firestore batch response.');
    const byName=new Map();
    for(const r of responses){if(r.found)byName.set(r.found.name,r.found);else if(r.missing)byName.set(r.missing,null);}
    return refs.map(ref=>{if(!byName.has(ref.name))throw Error('Missing Firestore batch response.');return snap(byName.get(ref.name),ref.id);});
  }
  const write=(ref,value,create)=>({update:{name:ref.name,fields:fields(value)},...(create?{currentDocument:{exists:false}}:{})});
  async function commit(writes,transaction){return req(':commit','POST',{writes,...(transaction?{transaction}:{})});}
  const query=(col,opts={})=>({
    doc:id=>makeRef(col,id),
    where(field,op,value){if(field!=='shop.ownerEmail'||op!=='=='||typeof value!=='string')throw Error('Unsupported filter.');return query(col,{...opts,filter:{fieldFilter:{field:{fieldPath:field},op:'EQUAL',value:encodeValue(value)}}});},
    orderBy(field){if(field!=='__name__')throw Error('Unsupported sort.');return query(col,{...opts,ordered:true});},
    startAfter(id){if(!validId(id))throw Error('Invalid page cursor.');return query(col,{...opts,after:id});},
    limit(n){if(!Number.isInteger(n)||n<1||n>51)throw Error('Invalid query limit.');return query(col,{...opts,n});},
    async get(){
      const structuredQuery={from:[{collectionId:col}],...(opts.filter?{where:opts.filter}:{}),
        ...(opts.ordered?{orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}]}:{}),
        ...(opts.after?{startAt:{values:[{referenceValue:resource+'/'+col+'/'+opts.after}],before:false}}:{}),...(opts.n?{limit:opts.n}:{})};
      const response=await req(':runQuery','POST',{structuredQuery});
      if(!Array.isArray(response))throw Error('Unexpected Firestore query.');
      return {docs:response.filter(row=>row.document).map(row=>snap(row.document,row.document.name.split('/').at(-1)))};
    }
  });
  return {
    collection(col){if(!allowed.has(col))throw Error('Collection not permitted.');return query(col);},
    async getAll(...args){const opts=args.at(-1)?.fieldMask?args.pop():{};return batchRead(args,undefined,opts.fieldMask);},
    batch(){const writes=[];return {delete(ref){writes.push({delete:ref.name});},commit:()=>commit(writes)};},
    async runTransaction(fn){
      // Firebase ID tokens use the optimistic model of the Firestore web SDK:
      // compare every read version in one atomic commit, rather than IAM-only BeginTransaction.
      for(let i=0;i<5;i++){
        try{
          const reads=new Map(),writes=new Map();
          const precondition=s=>s.exists?{updateTime:s.updateTime}:{exists:false};
          const conflict=()=>Object.assign(Error('Document changed while reading.'),{code:'ABORTED'});
          const tx={
            async get(ref){
              if(writes.size)throw Error('Firestore transaction reads must precede writes.');
              const s=(await batchRead([ref]))[0];
              if(s.exists&&!s.updateTime)throw Error('Firestore response missing version.');
              if(reads.has(ref.name)&&JSON.stringify(precondition(reads.get(ref.name)))!==JSON.stringify(precondition(s)))throw conflict();
              reads.set(ref.name,s);return s;
            },
            set(ref,data){
              if(!reads.has(ref.name))throw Error('Unconditional transaction write is not permitted.');
              writes.set(ref.name,{...write(ref,data,false),currentDocument:precondition(reads.get(ref.name))});
            },
            create(ref,data){writes.set(ref.name,write(ref,data,true));}
          };
          const result=await fn(tx);
          // The verify write operation is used by the official Firebase JS SDK to
          // ensure unchanged read-only documents in the same atomic commit.
          if(writes.size){
            for(const [name,s] of reads)if(!writes.has(name))writes.set(name,{verify:name,currentDocument:precondition(s)});
            await commit([...writes.values()]);
          }
          return result;
        }catch(e){
          if(!['ABORTED','FAILED_PRECONDITION','ALREADY_EXISTS'].includes(e.code)||i===4)throw e;
          await delay(20*2**i);
        }
      }
    }
  };
}
