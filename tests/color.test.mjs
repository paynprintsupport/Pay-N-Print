import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {PDFDocument,PDFName} from 'pdf-lib';
import {packJob,unpackJob} from '../station/ui/portable.mjs';
import {printFile} from '../station/ui/print-file.mjs';
const n=1600*2264;
const pixels=new Uint8Array(n*3).fill(255);
pixels.set([241,12,33,0,255,64,0,31,232]);
const job={pages:1,copies:2,duplex:true,color:true,pixels};
test('colour pass and standalone file preserve RGB and reject a different format',async()=>{
 for (const usePIN of [true,false]){
  const packet=await packJob(job,usePIN);
  assert.equal(await packet.file.slice(0,4).text(),usePIN?'PNP3':'PNP4');
  const opened=await unpackJob(packet.file,packet.code);
  assert.equal(opened.color,true);
  assert.equal(!!opened.verifier,usePIN);
  assert.equal(opened.ref,packet.ref);assert.deepEqual(opened.pixels,pixels);
  if(usePIN){
   const raw=new TextEncoder().encode('PNP3/'+packet.ref+'/'+packet.pin);
   assert.equal(opened.verifier,Buffer.from(await crypto.subtle.digest('SHA-256',raw)).toString('hex'));
  }
  await assert.rejects(unpackJob(new Blob(['PNP2',packet.file.slice(4)]),packet.code));
 }
 await assert.rejects(packJob({...job,pixels:pixels.slice(0,n)}));
 await assert.rejects(packJob({...job,copies:1,pages:7}),/settings/);
});
test('RGB A4 output has exact channel order and a separate blank duplex back',async()=>{
 const pdf=await PDFDocument.load(await (await printFile(job)).arrayBuffer());
 assert.equal(pdf.getPageCount(),3);
 const ref=pdf.getPage(0).node.Resources().lookup(PDFName.of('XObject')).lookup(PDFName.of('Sheet'));
 assert.equal(ref.dict.get(PDFName.of('ColorSpace')).toString(),'/DeviceRGB');
 const data=inflateSync(ref.contents);
 assert.equal(data.length,pixels.length);assert.equal(data.compare(pixels),0);
 await assert.rejects(printFile({...job,color:false}),/invalidJob/);
});
