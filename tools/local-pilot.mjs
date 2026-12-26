import {randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';
import {createServer} from 'vite';
Object.assign(process.env,{PNP_LOCAL:'1',PNP_PILOT_MODE:'emulator',
 FIREBASE_AUTH_EMULATOR_HOST:'127.0.0.1:9099', FIRESTORE_EMULATOR_HOST:'127.0.0.1:8080',
 PNP_AGENT_TOKEN:randomBytes(32).toString('hex')});
const server=await createServer({mode:'emulator',server:{port:5173,strictPort:true,host:'127.0.0.1'}});
await server.listen();
console.log('Open http://127.0.0.1:5173/pilot.html');
if(!process.argv.includes('--manual')){
  const child=spawn(process.execPath,['agent/dry-run.mjs','--watch'],{
    stdio:'inherit',env:{PNP_AGENT_TOKEN:process.env.PNP_AGENT_TOKEN,PNP_PILOT_ORIGIN:'http://127.0.0.1:5173'}});
  process.once('exit',()=>child.kill());
  child.once('exit',()=>console.log('Dry-run agent stopped.'));
}
