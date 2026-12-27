export function save(url,name){
  const a=document.createElement('a');
  a.href=url;a.download=name;a.click();
  if(url.startsWith('blob:'))setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export function report(name,rows){
  function cell(value){
    const v=String(value??'');
    return '"'+(/^[\s\u200b]*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"';
  }
  const lines=rows.map(row=>row.map(cell).join(',')).join('\r\n');
  save(URL.createObjectURL(new Blob(['\ufeff',lines],{type:'text/csv;charset=utf-8'})),name+'.csv');
}
export function ordersCSV(shop){
  report('PayNPrint-'+shop.id,[['Shop ID','Order','Time (UTC)','Source','Pages','Copies','Sides','Sheets','Estimate (INR)','Status','Receipt','Confirmed by','Refund recorded by','Print mode','Payment first','Print authorized (UTC)','Station review (UTC)','Station sheets checked (UTC)','Station pickup verified (UTC)'],
    ...shop.jobs.map(j=>[shop.id,j.ref,new Date(j.created).toISOString(),j.source,j.pages,j.copies,j.sides,j.sheets,j.amount/100,j.status,j.receipt,j.confirmedBy,j.refundedBy,j.color?'Colour':'B&W',j.strict?'Yes':'No',...[j.claimedAt,j.station?.reviewAt,j.station?.readyAt,j.station?.collectedAt].map(v=>v?new Date(v).toISOString():'')])]);
}
