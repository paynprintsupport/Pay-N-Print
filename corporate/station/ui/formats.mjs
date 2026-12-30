// One input pipeline for the calculator, print station and portable version.
export const formats = ['pdf','jpg','jpeg','png','webp','bmp','doc','docx','xls','xlsx','ppt','pptx','txt','csv'];
const ext = f => f.name.toLowerCase().split('.').pop();
const limit = 10*1024*1024;
const page = [595.28,841.89];
export function validateFiles(files) {
  if (!files.length || files.length>10 || files.reduce((n,file)=>n+file.size,0)>limit) throw Error('tooLarge');
  for (const f of files) if (!f.size || !formats.includes(ext(f))) throw Error('badPdf');
}
async function office(file,asset) {
  const response=await fetch(asset('office.js'));
  if (!response.ok) throw Error('officeFailed');
  const url=URL.createObjectURL(new Blob([await response.arrayBuffer()],{type:'text/javascript'}));
  let worker,timer;
  try {
    worker=new Worker(url);
    const buffer=await file.arrayBuffer();
    return await new Promise((resolve,reject)=>{
      const stop=()=>reject(Error('officeFailed'));
      timer=setTimeout(stop,45000);
      worker.onerror=stop;
      worker.onmessage=e=>e.data instanceof Uint8Array?resolve(e.data):stop();
      worker.postMessage(buffer,[buffer]);
    });
  } finally {
    clearTimeout(timer);
    worker?.terminate();
    URL.revokeObjectURL(url);
  }
}

function paper() {
  const canvas=document.createElement('canvas');
  canvas.width=1600;
  canvas.height=2264;
  const ctx=canvas.getContext('2d',{alpha:false});
  ctx.fillStyle='white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  return ctx;
}
async function addCanvas(pdf,c) {
  const blob=await new Promise((resolve,reject)=>c.canvas.toBlob(b=>b?resolve(b):reject(Error()),'image/jpeg',0.92));
  c.canvas.width=c.canvas.height=0;
  const jpg=await pdf.embedJpg(await blob.arrayBuffer());
  pdf.addPage(page).drawImage(jpg,{x:0,y:0,width:page[0],height:page[1]});
}
async function imagePage(pdf,file) {
  const header=new Uint8Array(await file.slice(0,12).arrayBuffer());
  const signature=[...header].map(n=>n.toString(16).padStart(2,'0')).join('');
  const kind=ext(file);
  const valid={jpg:'ffd8ff',jpeg:'ffd8ff',png:'89504e470d0a1a0a',bmp:'424d',webp:'52494646'};
  if(!signature.startsWith(valid[kind]) || (kind==='webp' && !signature.endsWith('57454250')))throw Error('badPdf');
  const img=await createImageBitmap(file,{imageOrientation:'from-image'});
  const c=paper();
  try {
    if(!img.width||!img.height||img.width*img.height>48000000)throw Error('tooLarge');
    const scale=Math.min(1500/img.width,2164/img.height);
    const w=img.width*scale,h=img.height*scale;
    c.imageSmoothingQuality='high';
    c.drawImage(img,(1600-w)/2,(2264-h)/2,w,h);
  } finally { img.close(); }
  await addCanvas(pdf,c);
}
async function textPages(pdf,file) {
  if(file.size>128*1024)throw Error('tooLarge');
  const content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  if(content.includes('\0')||!content.trim()) throw Error('badPdf');
  await Promise.all([document.fonts.load('36px Telugu','తెలుగు'),document.fonts.load('36px Jakarta','Aa')]);
  function fresh() {
    const c=paper();
    c.font='36px Jakarta, Telugu, sans-serif';
    c.fillStyle='#111';
    return c;
  }
  let c=fresh(), y=140;
  const line=async s=>{
    if (y>2150) {
      if(pdf.getPageCount()>=40) throw Error('tooLarge');
      await addCanvas(pdf,c);
      c=fresh(); y=140;
    }
    c.fillText(s,100,y);
    y+=58;
  };
  const segments=new Intl.Segmenter('te',{granularity:'grapheme'});
  for (const p of content.replace(/\r\n?/g,'\n').replace(/\t/g,'    ').split('\n')) {
    let text='';
    for(const {segment} of segments.segment(p)){
      if(c.measureText(text+segment).width>1400) { await line(text); text=''; }
      text+=segment;
    }
    await line(text);
  }
  await addCanvas(pdf,c);
}
export async function prepareFiles(files,asset,loadWriter) {
  validateFiles(files);
  if(files.length===1&&ext(files[0])==='pdf')return files[0];
  const {PDFDocument}=await loadWriter();
  const merged=await PDFDocument.create();
  for(const f of files){
    const suffix=ext(f);
    if(['jpg','jpeg','png','webp','bmp'].includes(suffix))await imagePage(merged,f);
    else if(['txt','csv'].includes(suffix))await textPages(merged,f);
    else {
      const bytes=suffix==='pdf'?await f.arrayBuffer():await office(f,asset);
      if(files.length===1)return new File([bytes],f.name+'.pdf',{type:'application/pdf'});
      const doc=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
      if (merged.getPageCount()+doc.getPageCount()>1000)throw Error('tooLarge');
      for(const pg of await merged.copyPages(doc,doc.getPageIndices()))merged.addPage(pg);
    }
  }
  const result=await merged.save();
  if (result.byteLength>limit) throw Error('tooLarge');
  return new File([result],(files.length===1?files[0].name:'PayNPrint-'+files.length+'-files')+'.pdf',{type:'application/pdf'});
}
