import {build} from 'vite';
import {join} from 'node:path';
import {copyFileSync, readFileSync, writeFileSync} from 'node:fs';

export async function buildFormats(root, destination) {
  const result=await build({
    configFile:false,publicDir:false,envDir:false,
    build:{write:false,target:'esnext',assetsInlineLimit:4000000,
      rolldownOptions:{input:join(root,'station/office-worker.mjs'),output:{format:'iife',codeSplitting:false}}},
  });
  const files=(Array.isArray(result)?result[0]:result).output;
  if(files.length!==1 || files[0].type!=='chunk')throw Error('Expected a single offline conversion worker');
  writeFileSync(join(destination,'office.js'),files[0].code);
  const modules=join(root,'node_modules');
  copyFileSync(join(modules,'pdf-lib/dist/pdf-lib.esm.min.js'),join(destination,'writer.mjs'));
  const licenses=['reamkit/LICENSE','pdf-lib/LICENSE.md','@expo-google-fonts/noto-sans/LICENSE_FONT',
    '@expo-google-fonts/noto-sans-telugu/LICENSE_FONT','@expo-google-fonts/noto-sans-devanagari/LICENSE_FONT',
    'fflate/LICENSE','fast-xml-parser/LICENSE'];
  writeFileSync(join(destination,'formats-license.txt'),licenses.map(p=>p+'\n'+readFileSync(join(modules,p),'utf8')).join('\n\n'));
}
