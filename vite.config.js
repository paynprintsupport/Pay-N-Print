import {defineConfig} from 'vite';
import {resolve} from 'node:path';

export default defineConfig(({command,mode})=>{
  const pilot=process.env.VERCEL_ENV==='preview'||(!process.env.VERCEL_ENV&&(command==='serve'||mode==='pilot'));
  return {
    build:{rolldownOptions:{input:pilot?{index:resolve('index.html'),pilot:resolve('pilot.html')}:resolve('index.html')}},
    plugins:[{
      name:'paynprint-pilot',
      transformIndexHtml(html,ctx){
        if(pilot&&ctx.path==='/index.html')return html.replace('<main class="wrap">','<main class="wrap"><a class="pilotLink" href="/pilot.html">ప్రింట్ ఆర్డర్ డెమో · Try a print order →</a>');
        return html;
      },
      configureServer(server){
        server.middlewares.use('/api/pilot',async(req,res)=>{
          if(process.env.PNP_LOCAL!=='1'){
            res.writeHead(404,{'Content-Type':'application/json'});res.end('{"error":"disabled"}');return;
          }
          const {default:handler}=await import('./api/pilot.js');
          await handler(req,res);
        });
      }
    }]
  };
});
