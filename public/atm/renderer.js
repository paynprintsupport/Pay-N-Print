// Local conversions only. No URLs are read from a document by this module.
const W=1600,H=2264,N=W*H;
const docTypes=['doc','docx','ppt','pptx','xls','xlsx'];
const imageTypes=['jpg','jpeg','png'];
function fail(code='invalid'){throw new Error(code)}
const asset=name=>new URL('/demo/'+name,location.href).href;
function convertOffice(buffer){
 return new Promise((resolve,reject)=>{
  const worker=new Worker('/demo/office.js');
  const close=()=>{clearTimeout(timer);worker.terminate()};
  const stop=()=>{close();reject(Error('office'))};
  const timer=setTimeout(stop,45000);
  worker.onerror=e=>{e.preventDefault();stop()};
  worker.onmessageerror=stop;
  worker.onmessage=e=>{
    if(!(e.data instanceof Uint8Array)||e.data.length>10485760)return stop();
    close();resolve(e.data);
  };
  worker.postMessage(buffer,[buffer]);
 });
}
function checkImage(bytes,ext){
 const u=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let w=0,h=0;
 if(ext==='png'){
  if(u.getUint32(0)!==0x89504e47||u.getUint32(4)!==0x0d0a1a0a||u.getUint32(12)!==0x49484452)fail();
  w=u.getUint32(16);h=u.getUint32(20);
 }else{
  if(u.getUint16(0)!==0xffd8)fail();
  let p=2;
  while(p+9<bytes.length){
   if(bytes[p++]!==255)fail();
   while(bytes[p]===255)p++;
   const tag=bytes[p++];
   if(tag===0xda||tag===0xd9)break;
   if(tag===1||(tag>=0xd0&&tag<=0xd7))continue;
   const size=u.getUint16(p);
   if(size<2||p+size>bytes.length)fail();
   if(tag>=0xc0&&tag<=0xcf&&![0xc4,0xc8,0xcc].includes(tag)){
    h=u.getUint16(p+3);w=u.getUint16(p+5);break;
   }
   p+=size;
  }
 }
 if(!w||!h)fail();
 if(w*h>32000000||w>16000||h>16000)fail('size');
}
export async function openFile(file){
 const ext=file?file.name.split('.').pop().toLowerCase():'pdf';
 if(!['pdf',...imageTypes,...docTypes].includes(ext))fail('format');
 if(file&&(!file.size||file.size>10485760))fail('size');
 let data=new Uint8Array(await file.arrayBuffer());
 const picture=imageTypes.includes(ext),office=docTypes.includes(ext);
 if(picture){
   checkImage(data,ext);
   const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
   return {count:1,picture,office,close:()=>bitmap.close(),draw:async(ctx)=>{
    const s=Math.min((W-96)/bitmap.width,(H-96)/bitmap.height);
    const w=bitmap.width*s,h=bitmap.height*s;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,(W-w)/2,(H-h)/2,w,h);
   }};
 }
 if(office){
   const signature=new DataView(data.buffer).getUint32(0);
   if(signature!==0x504b0304&&signature!==0xd0cf11e0)fail('office');
   data=await convertOffice(data.buffer);
 }
 if(!new TextDecoder().decode(data.slice(0,1024)).includes('%PDF-'))fail();
 const pdf=await import('/atm/pdf.mjs');
 pdf.GlobalWorkerOptions.workerSrc='/atm/pdf.worker.mjs';
 const task=pdf.getDocument({data,stopAtErrors:true,enableXfa:false,isEvalSupported:false,
  cMapUrl:asset('cmaps/'),cMapPacked:true,standardFontDataUrl:asset('standard_fonts/'),
  iccUrl:asset('iccs/'),wasmUrl:asset('wasm/'),useWasm:false,useWorkerFetch:true,
  useSystemFonts:false,maxImageSize:32000000});
 try{
  const doc=await task.promise;
  if(!doc.numPages||doc.numPages>100)fail('pages');
  return {count:doc.numPages,picture,office,close:()=>task.destroy().catch(()=>{}),draw:async(ctx,n)=>{
    const page=await doc.getPage(n);
    try{
      const initial=page.getViewport({scale:1});
      const scale=Math.min(W/initial.width,H/initial.height);
      if(!(scale>0&&Number.isFinite(scale)))fail();
      const vp=page.getViewport({scale});
      await page.render({canvasContext:ctx,viewport:vp,background:'white',
        transform:[1,0,0,1,(W-vp.width)/2,(H-vp.height)/2],annotationMode:pdf.AnnotationMode.ENABLE}).promise;
    }finally{page.cleanup()}
  }};
 }catch(e){await task.destroy().catch(()=>{});throw e}
}
// Count contiguous rectangles just as the Go driver does before StartDoc.
function fits(a,w,h){
 const right=new Int32Array(w),end=new Int32Array(w),tone=new Uint8Array(w);
 let count=0;
 for(let y=0;y<h;y++){
  const offset=y*w;
  for(let x=0;x<w;){
   const shade=a[offset+x];
   let r=x+1;
   while(r<w&&a[offset+r]===shade)r++;
   if(shade){
    if(!(right[x]===r&&end[x]===y&&tone[x]===shade))if(++count>120000)return false;
    right[x]=r;end[x]=y+1;tone[x]=shade;
   }
   x=r;
  }
 }
 return true;
}
// Build the preview from the very nibbles sent to Windows, including any
// detail reduction for a complex page. White is zero. Black is 15.
export async function drawSheet(doc,n,preview,strong){
 const src=document.createElement('canvas');src.width=W;src.height=H;
 const ctx=src.getContext('2d',{alpha:false,willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
 await doc.draw(ctx,n);
 const reduced=document.createElement('canvas');
 const c=reduced.getContext('2d',{alpha:false,willReadFrequently:true});
 const out=preview.getContext('2d',{alpha:false});
 const rgba=out.createImageData(W,H),dest=rgba.data;
 let a,w,h,factor;
 for(factor of [1,1.35,1.67,2,2.5,3,4,5,6]){
   w=Math.round(W/factor);h=Math.round(H/factor);
   reduced.width=w;reduced.height=h;
   c.imageSmoothingQuality='high';
   c.drawImage(src,0,0,w,h);
   const raw=c.getImageData(0,0,w,h).data;
   a=new Uint8Array(w*h);
   for(let i=0,j=0;i<a.length;i++,j+=4){
    const gray=(77*raw[j]+150*raw[j+1]+29*raw[j+2]+128)>>8;
    a[i]=strong?(gray<181?15:0):15-Math.round(gray/17);
   }
   if(fits(a,w,h))break;
 }
 src.width=reduced.width=0;
 const packet=new Uint8Array(8+N/2);
 packet.set(new TextEncoder().encode('PNP-Q4G4'));
 let ink=0;
 for(let y=0,i=0;y<H;y++){
  const row=Math.floor(y*h/H)*w;
  for(let x=0;x<W;x++,i++){
    const b=a[row+Math.floor(x*w/W)];
    ink+=b;packet[8+(i>>1)]|=b<<((i&1)?0:4);
    const j=i*4;
    dest[j]=dest[j+1]=dest[j+2]=255-17*b;
    dest[j+3]=255;
  }
 }
 if(ink<960)fail('blank');
 if(ink>N*12)fail('dark');
 out.putImageData(rgba,0,0);
 return {packet,reduced:factor>1};
}
