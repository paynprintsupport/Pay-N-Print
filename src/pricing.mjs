// All amounts are integer paise. These are provisional shop tariffs, not approved prices.
export const COLOR_RATES = Object.freeze({A4:1000, Letter:1000, Legal:1000});
export const RATES = Object.freeze({A4:200, Letter:200, Legal:300});
export const LIMITS = Object.freeze({files:10, fileBytes:25*1024*1024, totalBytes:50*1024*1024, pages:1000, copies:500, impressions:20000});
export const STATUSES = Object.freeze(['RECEIVED','ACCEPTED','READY','COLLECTED','CANCELLED']);
export function lineQuote(pages, copies, paper, sides, rates=RATES) {
  if (!Number.isInteger(pages) || pages<1 || pages>LIMITS.pages) throw new Error('Invalid page count');
  if (!Number.isInteger(copies) || copies<1 || copies>LIMITS.copies) throw new Error('Invalid copies');
  if (!Object.hasOwn(RATES,paper)) throw new Error('Unsupported paper size');
  if (!Number.isInteger(rates[paper]) || rates[paper]<50 || rates[paper]>20000) throw new Error('Invalid shop tariff');
  if (!['single','double'].includes(sides)) throw new Error('Invalid sides');
  const impressions=pages*copies;
  if(impressions>LIMITS.impressions) throw new Error('Too many printed pages');
  return {pages,copies,paper,sides,impressions,sheets:Math.ceil(pages/(sides==='double'?2:1))*copies,amount:rates[paper]*impressions};
}
export function canTransition(from,to) {
  return ({RECEIVED:['ACCEPTED','CANCELLED'],ACCEPTED:['READY','CANCELLED'],READY:['COLLECTED','CANCELLED'],COLLECTED:[],CANCELLED:[]}[from]||[]).includes(to);
}

// Optional shop duplex tariff is per physical sheet, with an optional single-side charge on each unpaired page.
export function shopQuote(pages,copies,sides,shop,color=false){
  // Colour is always per printed side, including both sides of duplex jobs.
  if(typeof color!=='boolean')throw Error('Invalid print mode');
  if(color)return lineQuote(pages,copies,'A4',sides,{A4:shop.colorRate});
  const q=lineQuote(pages,copies,'A4',sides,{A4:shop.rate??200});
  if(sides==='double'&&shop.duplexRate){
    if(!Number.isInteger(shop.duplexRate)||shop.duplexRate<50||shop.duplexRate>20000)throw Error('Invalid duplex tariff');
    const singles=shop.oddSingle&&pages%2?copies:0;
    q.amount=(q.sheets-singles)*shop.duplexRate+singles*(shop.rate??200);
  }
  return q;
}
