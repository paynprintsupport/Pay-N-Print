import { get, put, list, BlobPreconditionFailedError } from '@vercel/blob';
import {ShopError} from './shop-service.mjs';

const prefix = process.env.VERCEL_ENV==='production'?'shops-v1':'test-shops-v1';
const location = id => (id.startsWith('_')?'control-'+prefix:prefix)+'/'+id+'.json';
const scope={access:'private',storeId:'store_j9HtYo69kXqGK7Hl'};
export const store={
  async ids(cursor){
    const result=await list({storeId:scope.storeId,prefix:prefix+'/',limit:25,cursor});
    return {ids:result.blobs.map(b=>b.pathname.slice(prefix.length+1)).filter(k=>/^[A-F0-9]{12}\.json$/.test(k))
      .map(k=>k.slice(0,-5)),cursor:result.hasMore?result.cursor:null};
  },
  async saveFile(id,key,buf){
    await put('files-'+prefix+'/'+id+'/'+key+'.pnp',buf,{...scope,ttlDays:1,
      contentType:'application/octet-stream',addRandomSuffix:false,allowOverwrite:false});
  },
  async file(id,key){
    const result=await get('files-'+prefix+'/'+id+'/'+key+'.pnp',{...scope,useCache:false});
    if(!result||result.statusCode!==200)throw new ShopError('unknown',404);
    return Buffer.from(await new Response(result.stream).arrayBuffer()).toString('base64');
  },
  async read(id){
    const result=await get(location(id),{...scope,useCache:false});
    if(!result)return null;
    if(result.statusCode!==200 || !result.blob.etag)throw Error();
    return {record:await new Response(result.stream).json(),tag:result.blob.etag};
  },
  async write(record,tag){
    try{
      await put(location(record.id),JSON.stringify(record),{...scope,contentType:'application/json',
        addRandomSuffix:false,...(tag?{ifMatch:tag}:{allowOverwrite:false})});
    }catch(e){
      if(e instanceof BlobPreconditionFailedError)throw new ShopError('changed',409);
      throw e;
    }
  },
};
