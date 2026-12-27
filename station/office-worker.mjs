import { Ream } from 'reamkit';
import regular from '@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf?inline';
import bold from '@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf?inline';
import telugu from '@expo-google-fonts/noto-sans-telugu/400Regular/NotoSansTelugu_400Regular.ttf?inline';
import hindi from '@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf?inline';

// A one-job worker. No external font, link or media fetches.
self.fetch = async () => { throw Error('Offline document conversion'); };
const cache = new Map();
const provider = { id: 'bundled', async resolve(request) {
  const src = request.script==='telugu' ? telugu : request.script==='devanagari' ? hindi : request.bold ? bold : regular;
  if (!cache.has(src)) cache.set(src,Uint8Array.from(atob(src.split(',')[1]), c=>c.charCodeAt(0)));
  return {kind:'bytes',bytes:cache.get(src),faceName:'Noto Sans',providerId:'bundled'};
} };

// Reject oversized and encrypted ZIP packages before expanding Office parts.
function inspect(bytes) {
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if (view.getUint32(0,true) === 0xe011cfd0) return;
  if (view.getUint32(0,true)!==0x04034b50) throw Error();
  let end = bytes.length - 22;
  while(end>=0 && end>=bytes.length-65557 && view.getUint32(end,true)!==0x06054b50) end--;
  if(end<0 || view.getUint32(end,true)!==0x06054b50) throw Error();
  const count=view.getUint16(end+10,true);
  if (!count || count>4096) throw Error();
  let at=view.getUint32(end+16,true), expanded=0;
  for(let i=0;i<count;i++) {
    if(view.getUint32(at,true)!==0x02014b50 || (view.getUint16(at+8,true)&1)) throw Error();
    const size=view.getUint32(at+24,true);
    expanded+=size;
    if(size>24*1024*1024 || expanded>60*1024*1024) throw Error();
    at+=46+view.getUint16(at+28,true)+view.getUint16(at+30,true)+view.getUint16(at+32,true);
    if(at>end)throw Error();
  }
}
self.onmessage = async ({data})=>{
  try {
    const bytes = new Uint8Array(data);
    inspect(bytes);
    const pdf = await Ream.parse(bytes).convert('pdf',{fontProviders:[provider]});
    if (!pdf.length || pdf.length>10*1024*1024) throw Error();
    self.postMessage(pdf,[pdf.buffer]);
  } catch { self.postMessage(null); }
};
