export const RATES=Object.freeze({bw:2,colour:10});
export const SAMPLES=Object.freeze([{id:'pdf',name:'Sample document.pdf',pages:3,type:'PDF'},{id:'word',name:'Sample letter.docx',pages:2,type:'DOCX'},{id:'image',name:'Sample photo.jpg',pages:1,type:'JPG'},{id:'png',name:'Sample form.png',pages:1,type:'PNG'}]);
export function makeQuote(files){
 if(!Array.isArray(files)||!files.length)throw new Error('Choose samples');
 const lines=files.map(file=>{
  if(!Number.isInteger(file.pages)||file.pages<1||file.pages>50||!Number.isInteger(file.copies)||file.copies<1||file.copies>20||!Object.hasOwn(RATES,file.mode))throw new Error('Invalid demonstration options');
  const sheets=file.pages*file.copies;return {...file,sheets,amount:sheets*RATES[file.mode]};
 });
 return {lines,sheets:lines.reduce((n,f)=>n+f.sheets,0),total:lines.reduce((n,f)=>n+f.amount,0)};
}
