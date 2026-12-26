// Compile one self-contained demonstration. Never use remote service settings.
import {build} from 'vite';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {extname} from 'node:path';
const result=await build({configFile:false,publicDir:false,mode:'offline',envDir:false,
  define:{'import.meta.env.VITE_PNP_SERVER':JSON.stringify('false')},
  build:{write:false,cssCodeSplit:false,assetsInlineLimit:1000000,
    rolldownOptions:{input:'src/pilot.js',output:{format:'es',codeSplitting:false}}}});
const {output}=Array.isArray(result)?result[0]:result;
const scripts=output.filter(i=>i.type==='chunk');
const css=output.find(i=>extname(i.fileName)==='.css')?.source;
if(!css||scripts.length!==1||css.includes('url(/assets/')||scripts[0].code.includes('/api/pilot'))throw Error('Unexpected offline dependencies');
function embed(path,mime){return 'data:'+mime+';base64,'+readFileSync('public/'+path).toString('base64')}
const icon=embed('icon.svg','image/svg+xml'),printer=embed('printer.webp','image/webp');
const script=scripts[0].code.replaceAll('/printer.webp',printer).replace(/<\/script/gi,'<\\/script');
const licenses=['fonts-license.txt','third-party.txt'].map(f=>readFileSync('public/'+f,'utf8').replaceAll('--','–')).join('\n');
let html=readFileSync('pilot.html','utf8').replaceAll('/icon.svg',icon).replaceAll('href="/"','href="https://www.paynprint.shop/"')
  .replace('</head>',()=>`<style>${css}</style></head>`)
  .replace('<script type="module" src="/src/pilot.js"></script>',()=>`<script type="module">${script}</script>\n<!--\n${licenses}\n-->`);
mkdirSync('offline',{recursive:true});
writeFileSync('offline/PayNPrint-Order-Demo.html',html);
