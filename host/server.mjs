import {createServer} from 'node:http';
import {createReadStream, existsSync, statSync, realpathSync} from 'node:fs';
import {resolve,join,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const LOOPBACK='127.0.0.1',MAX_BODY=1_000_000;
const domains=new Set(['paynprint.shop','www.paynprint.shop','atm-test.paynprint.shop','localhost','127.0.0.1']);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg','.pdf':'application/pdf','.woff2':'font/woff2','.wasm':'application/wasm','.exe':'application/octet-stream','.txt':'text/plain; charset=utf-8','.bcmap':'application/octet-stream','.pfb':'application/octet-stream','.ttf':'font/ttf'};
const routes=new Map([['/','/index.html'],['/atm','/atm/entry.html'],['/atm/admin','/atm/dashboard.html'],['/atm/shop','/atm/dashboard.html'],['/admin','/atm/dashboard.html'],['/shops','/atm/dashboard.html'],['/atm/status','/atm/status.html'],['/atm-demo','/atm-demo/index.html'],['/demo','/demo/index.html']]);
const headers=res=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 res.setHeader('Cross-Origin-Opener-Policy','same-origin-allow-popups');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://www.gstatic.com https://checkout.razorpay.com 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.razorpay.com https://*.googleusercontent.com; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' https://*.googleapis.com https://*.firebaseapp.com https://*.razorpay.com https://*.google.com; frame-src https://*.firebaseapp.com https://*.google.com https://*.razorpay.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://*.razorpay.com https://*.google.com");
};
function error(res,status,message){if(res.headersSent){res.destroy();return}res.statusCode=status;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify({error:message}))}
async function body(req){
 const size=Number(req.headers['content-length']??0);if(!Number.isFinite(size)||size>MAX_BODY)throw Object.assign(Error('Request too large.'),{status:413});
 const parts=[];let total=0;
 for await(const part of req){total+=part.length;if(total>MAX_BODY){throw Object.assign(Error('Request too large.'),{status:413})}parts.push(part)}
 return Buffer.concat(parts);
}
function staticPath(raw,publicDir,corporateDir){
 const decoded=decodeURIComponent(raw);
 if(/[\\\0]/.test(decoded)||decoded.split('/').some(s=>s==='..'||s.startsWith('.')))return null;
 const mapped=routes.get(decoded)??(/^\/print\/[a-zA-Z0-9_-]{1,80}$/.test(decoded)?'/atm/print.html':decoded);
 if(mapped.startsWith('/api/'))return null;
 // ATM pages take precedence; corporate build supplies the homepage and local calculator.
 for(const dir of [publicDir,corporateDir]){
  if(!existsSync(dir))continue;
  const path=resolve(dir,'.'+mapped);
  if(!path.startsWith(dir+sep)||!existsSync(path)||!statSync(path).isFile())continue;
  const real=realpathSync(path);if(!real.startsWith(realpathSync(dir)+sep))continue;
  if(!mime[extname(real)]&&!real.endsWith('.zip'))continue;
  return real;
 }return null
}
export function createHost({api={},publicDir=join(root,'public'),corporateDir=join(root,'corporate','dist'),log=()=>{}}={}){
 const hits=new Map();let inFlight=0;
 const timer=setInterval(()=>{const now=Date.now();for(const [key,r] of hits)if(r.expires<now)hits.delete(key)},60_000);timer.unref();
 const server=createServer(async(req,res)=>{
  headers(res);
  try{
   const host=String(req.headers.host??'').split(':')[0].toLowerCase();if(!domains.has(host))return error(res,421,'Unknown host.');
   const url=new URL(req.url,'http://127.0.0.1');if(!req.url?.startsWith('/')||url.origin!=='http://127.0.0.1')return error(res,400,'Invalid request.');
   // Cloudflare's public hostname is the only intended public traffic, no forwarded host trust.
   const isApi=url.pathname.startsWith('/api/');
   if(isApi){
    res.setHeader('Cache-Control','private, no-store');
    const key=String(req.headers['cf-connecting-ip']??req.socket.remoteAddress??'unknown').slice(0,64);
    const now=Date.now(),last=hits.get(key),entry=last?.expires>now?last:{count:0,expires:now+60_000};
    if(!last&&hits.size>=5000)return error(res,429,'Server busy.');
    hits.set(key,entry);if(++entry.count>400||inFlight>=40)return error(res,429,'Server busy. Try again.');
    inFlight++;
    try{
     const handler=api[url.pathname];if(!handler)return error(res,404,'Unknown operation.');
     if(req.method==='POST'){
      const origin=req.headers.origin;
      if(origin&&!['https://paynprint.shop','https://www.paynprint.shop','https://atm-test.paynprint.shop','http://localhost:8787','http://127.0.0.1:8787'].includes(origin))return error(res,403,'Origin not allowed.');
      const raw=await body(req);
      if(url.pathname==='/api/payment-webhook'){
       const request=new Request('http://127.0.0.1'+url.pathname,{method:'POST',headers:req.headers,body:raw});
       const result=await handler(request);res.statusCode=result.status;result.headers.forEach((v,k)=>res.setHeader(k,v));return res.end(Buffer.from(await result.arrayBuffer()));
      }
      req.body=raw.toString('utf8');return await handler(req,res);
     }
     if(req.method!=='GET'||url.pathname==='/api/payment-webhook')return error(res,405,'Method not allowed.');
     return await handler(req,res);
    }finally{inFlight--}
   }
   if(!['GET','HEAD'].includes(req.method))return error(res,405,'Method not allowed.');
   const file=staticPath(url.pathname,resolve(publicDir),resolve(corporateDir));if(!file)return error(res,404,'Page not found.');
   if(url.pathname.startsWith('/atm')||url.pathname.startsWith('/print/')||['/admin','/shops'].includes(url.pathname)){
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');
   }else res.setHeader('Cache-Control','public, max-age=300');
   res.setHeader('Content-Type',mime[extname(file)]??'application/zip');res.setHeader('Content-Length',statSync(file).size);
   if(file.endsWith('.exe'))res.setHeader('Content-Disposition','attachment');
   if(req.method==='HEAD')return res.end();
   const stream=createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);
  }catch(e){log('Request did not complete.');error(res,e.status??400,e.status?e.message:'Invalid request.')}
 });
 server.requestTimeout=30_000;server.headersTimeout=12_000;server.keepAliveTimeout=5_000;server.on('close',()=>clearInterval(timer));
 return server;
}
export async function start(){
 const {mkdirSync,readFileSync,writeFileSync}=await import('node:fs');
 const {randomBytes}=await import('node:crypto');
 const e=process.env;
 if(e.VERCEL_ENV)throw Error('Use the Windows server, not Vercel.');
 e.PNP_SELFHOST='1';e.ATM_FILE_MODE='relay';e.ATM_PUBLIC_ORIGIN='https://paynprint.shop';
 const dataDir=resolve(e.PNP_DATA_DIR??join(e.LOCALAPPDATA??root,'PayNPrint','Server'));
 for(const web of [join(root,'public'),join(root,'corporate','dist')])if(dataDir===web||dataDir.startsWith(web+sep))throw Error('Private data folder cannot be web-accessible');
 e.PNP_DATA_DIR=dataDir;mkdirSync(dataDir,{recursive:true,mode:0o700});
 const {paymentMode,paymentConfigured}=await import('../only-atm/payment-mode.mjs');
 const mode=paymentMode(e);if(mode==='test'&&e.PNP_TEST_ORIGIN==='https://atm-test.paynprint.shop')e.ATM_PUBLIC_ORIGIN=e.PNP_TEST_ORIGIN;
 if(e.PNP_PAYMENT_MODE==='live'&&mode!=='live')throw Error('Live payment approval gate not satisfied.');
 if(mode==='live'&&(!paymentConfigured(e)||!e.ATM_FIREBASE_PROJECT_ID||!e.ATM_FIREBASE_API_KEY||!e.ATM_FIREBASE_AUTH_DOMAIN||!e.ATM_SUPER_ADMIN_UIDS))throw Error('Complete live configuration before starting.');
 const privateDir=join(dataDir,mode);mkdirSync(privateDir,{recursive:true,mode:0o700});
 const keyFile=join(privateDir,'relay.key');
 if(!existsSync(keyFile))writeFileSync(keyFile,randomBytes(32).toString('hex'),{mode:0o600,flag:'wx'});
 e.ATM_RELAY_KEY=readFileSync(keyFile,'utf8').trim();if(!/^[0-9a-f]{64}$/.test(e.ATM_RELAY_KEY))throw Error('Private relay key unavailable. Do not replace it while orders exist.');
 const [{default:atm},{default:jobs},{default:health},{POST:webhook}]=await Promise.all([import('../api/atm.mjs'),import('../api/jobs.mjs'),import('../api/health.mjs'),import('../api/payment-webhook.mjs')]);
 const server=createHost({api:{'/api/atm':atm,'/api/jobs':jobs,'/api/health':health,'/api/payment-webhook':webhook},log:msg=>console.warn(msg)});
 server.listen(8787,LOOPBACK);await once(server,'listening');
 console.log('PayNPrint Server: http://127.0.0.1:8787  |  '+mode.toUpperCase()+' PAYMENT MODE');
 console.log('Health: http://127.0.0.1:8787/atm/status');
 return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))start().catch(()=>{console.error('Server could not start. Check private configuration, Node version and port 8787.');process.exitCode=1});
