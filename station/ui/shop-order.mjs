// Only installed on a published shop route. Document bytes require a second explicit opt-in.
export async function outlet(slug,isTelugu){
  const t=(en,te)=>isTelugu()?te:en;
  const $=id=>document.getElementById(id);
  const node=(tag,v)=>{const n=document.createElement(tag);if(v)n.textContent=v;return n;};
  const button=(v,fn)=>{const b=node('button',v);b.type='button';b.onclick=fn;return b;};
  const send=async(action,fields={})=>{
    const res=await fetch('/api/shops',{method:'POST',credentials:'omit',cache:'no-store',
      headers:{'Content-Type':'application/json','X-PnP-Shop':'1'},body:JSON.stringify({action,slug,...fields}),signal:AbortSignal.timeout(45000)});
    const data=await res.json();
    if(!res.ok)throw Error(data.error);
    return data;
  };
  const section=node('section');section.className='card';section.id='tracking';section.hidden=true;
  const brand=node('div');brand.id='outletBrand';$('editor').before(brand,section);
  const container=node('section');container.id='sendPanel';$('passTicket').after(container);
  document.documentElement.classList.add('outlet');
  $('editor').hidden=true;
  let shop,tracking,job;
  const m=/^#track=(PN-[A-F0-9]{12})\.([A-F0-9]{64})$/.exec(location.hash);
  if(m){
    tracking={ref:m[1],token:m[2]};
    history.replaceState(null,'',location.pathname+location.search);
  }
  const problem=()=>t('Cannot check this order. Check your private link or try again.','ఆర్డర్ వివరాలు అందలేదు. మీ ప్రైవేట్ లింక్ సరిచూసి మళ్లీ ప్రయత్నించండి.');
  const url=()=>location.origin+'/'+slug+'#track='+tracking.ref+'.'+tracking.token;
  function receipt(root){
    const state=({waiting:'వేచి ఉంది',printing:'ప్రింటింగ్',ready:'సిద్ధం',collected:'తీసుకున్నారు',cancelled:'రద్దు',unpaid:'చెల్లించలేదు',cash:'నగదు',upi:'UPI',refunded:'తిరిగి ఇచ్చారు'});
    const label=k=>t(k,state[k]);
    const text=job.ref+' · '+(job.color?t('Colour','కలర్'):t('B&W','నలుపు తెలుపు'))+' · '+label(job.status)+' · ₹'+job.amount/100+' · '+label(job.receipt);
    const input=node('input');input.value=url();input.readOnly=true;input.setAttribute('aria-label','Tracking URL');
    const copy=button(t('Copy private tracking link','ట్రాకింగ్ లింక్ కాపీ చేయండి'),async()=>{
      try{await navigator.clipboard.writeText(input.value);copy.textContent=t('Copied','కాపీ అయింది');}catch{input.select();}
    });
    root.replaceChildren(node('b',text),node('p',t('Save this private link before leaving. Anyone with it can check or cancel a waiting unpaid order.','వెళ్లే ముందు ఈ లింక్ భద్రపరచండి. లింక్ ఉన్నవారు స్థితి చూడవచ్చు. చెల్లించని, వేచి ఉన్న ఆర్డర్ రద్దు చేయవచ్చు.')),input,copy);
    if(job.strict&&job.status==='waiting'&&job.fileUntil<=Date.now())root.append(node('p',t('File expired. Check with the shop before paying.','ఫైల్ గడువు ముగిసింది. చెల్లించే ముందు షాపులో అడగండి.')));
    else if(job.status==='waiting')root.append(node('p',job.fileUntil>Date.now()?
      t('Encrypted file sent. Save a backup and give the opening code separately to the operator. Keep your PIN private.','ఎన్‌క్రిప్ట్ చేసిన ఫైల్ పంపాం. బ్యాకప్ ఉంచి, పొడవైన కోడ్‌ను విడిగా సిబ్బందికి ఇవ్వండి. పిన్ రహస్యంగా ఉంచండి.'):
      t('Bring your .pnp file and opening code separately. Keep your PIN private.','.pnp ఫైల్, పొడవైన కోడ్ విడిగా ఇవ్వండి. పిన్ రహస్యంగా ఉంచండి.')));
    root.append(button(t('Refresh status','స్థితి చూడండి'),()=>check('track')));
    if(job.status==='waiting'&&job.receipt==='unpaid')root.append(button(t('Cancel order','రద్దు చేయండి'),()=>{
      if(confirm(t('Cancel this order?','ఆర్డర్ రద్దు చేయాలా?')))check('cancel');
    }));
  }
  async function check(action){
    const current=tracking;
    try{
      const data=await send(action,current);
      if(tracking===current){job=data.job;paint();if($('portableDialog').open)receipt(container);}
    }catch{
      if(tracking===current){
        section.hidden=false;section.append(node('p',problem()));
        if(!job)section.append(button(t('Retry','మళ్లీ ప్రయత్నించండి'),()=>check('track')));
      }
    }
  }
  function paint(){
    if(shop){
      brand.dataset.theme=shop.theme;
      brand.textContent=(shop.tagline?shop.tagline+'  ·  ':'')+(shop.duplex&&shop.duplexRate?
        t('B&W · Duplex per sheet ₹','నలుపు తెలుపు · రెండు వైపుల షీట్ ధర ₹')+shop.duplexRate/100:shop.open&&!shop.duplex?t('Single-sided only','ఒక వైపు మాత్రమే'):'');
      if(shop.open&&shop.duplex&&shop.duplexRate&&shop.oddSingle)brand.textContent+=t(' · Odd last page at the single-sided rate',' · చివరి బేసి పేజీకి ఒక వైపు ధర');
      if(shop.open)brand.textContent+=(brand.textContent?' · ':'')+t('Maximum ','గరిష్ఠంగా ')+shop.maxCopies+t(' copies and ',' కాపీలు, ')+shop.maxSides+t(' printed sides per order',' ప్రింట్ వైపులు');
      if(shop.open&&shop.colorRate)brand.textContent+=t(' · Colour per side ₹',' · కలర్ ఒక్కో వైపు ₹')+shop.colorRate/100+t(' · Up to 6 colour pages per copy',' · కాపీకి 6 కలర్ పేజీల వరకు');
      if(shop.open&&shop.strict)brand.textContent+=t(' · Pay at the counter before printing. Encrypted .pnp required, up to 2 MB.',' · ప్రింట్‌కు ముందు కౌంటర్‌లో చెల్లించండి. 2 MB లోపు ఎన్‌క్రిప్ట్ చేసిన .pnp తప్పనిసరి.');
      brand.hidden=!brand.textContent;
    }else brand.hidden=true;
    $('mode').textContent=t('Shop order · Pilot','షాపు ఆర్డర్ · ప్రయోగ దశ');
    $('privacy').textContent=t('Use sample documents only. No automatic payment or printing.','నమూనా ఫైళ్లనే వాడండి. ఆటోమేటిక్ చెల్లింపు, ప్రింటింగ్ లేవు.');
    document.querySelector('h1').textContent=shop?.name||t('Shop unavailable','షాపు అందుబాటులో లేదు');
    document.querySelector('.heading p').textContent=shop?.open?
      'A4 · '+t('Black & white','నలుపు తెలుపు')+' · ₹'+shop.rate/100+t(' per side. Choose files, create a pass and send the order.',' ఒక్కో వైపుకు. ఫైళ్లు ఎంచుకుని పాస్ తయారు చేసి ఆర్డర్ పంపండి.'):
      t('This link is not accepting new orders. Check the link with the shop.','ఈ లింక్ కొత్త ఆర్డర్లు స్వీకరించడం లేదు. షాపుతో లింక్ సరిచూడండి.');
    $('editor').hidden=!shop?.open;
    if(job){section.hidden=false;receipt(section);}
  }
  function pass(result,plan){
    container.replaceChildren();
    if(!result||!shop?.open)return;
    if((plan.color&&(!shop.colorRate||(plan.duplex&&!shop.colorDuplex)||plan.pages>6))||plan.copies>shop.maxCopies||plan.copies*plan.pages>shop.maxSides){
      container.append(node('p',t('This order exceeds the shop limit. Reduce copies or select fewer pages, or ask at the counter.','షాపు పరిమితి మించింది. కాపీలు లేదా పేజీలు తగ్గించండి లేదా కౌంటర్‌లో అడగండి.')));return;
    }
    const {ref,file}=result;
    const required=t('Select the encrypted file option to send this order. Pay at the counter before printing.','ఆర్డర్ పంపడానికి ఎన్‌క్రిప్ట్ చేసిన ఫైల్ ఎంపికను టిక్ చేయండి. ప్రింట్‌కు ముందు కౌంటర్‌లో చెల్లించండి.');
    if(shop.strict&&file.size>2097152){container.append(node('p',t('This shop requires an encrypted pass up to 2 MB. Select fewer pages or speak to staff.','ఈ షాపుకు 2 MB లోపు పాస్ అవసరం. తక్కువ పేజీలు ఎంచుకోండి లేదా సిబ్బందిని అడగండి.')));return;}
    const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
    const opt=node('input');opt.type='checkbox';opt.id='attach';
    const option=node('label');option.append(opt,t(' Include encrypted .pnp for this shop. Download access lasts up to 24 hours.',' ఈ షాపుకి ఎన్‌క్రిప్ట్ చేసిన .pnp కూడా పంపండి. గరిష్ఠంగా 24 గంటలు డౌన్‌లోడ్ చేయవచ్చు.'));
    const info=node('p',t('Send the reference, settings and estimate to this shop. The opening code and pickup PIN stay on your device. Only use test files.','ఆర్డర్ నంబర్, సెట్టింగులు, అంచనా ధర ఈ షాపుకి పంపండి. కోడ్, పిన్ మీ దగ్గరే ఉంటాయి. నమూనా ఫైళ్లు మాత్రమే వాడండి.'));
    const message=node('p');
    const submit=button(t('Send order to ','ఆర్డర్ పంపండి · ')+shop.name,async()=>{
      if(shop.strict&&!opt.checked){message.textContent=required;return;}
      submit.disabled=opt.disabled=$('portableClose').disabled=true;
      message.textContent=t('Sending…','పంపుతున్నాం…');
      const stop=e=>e.preventDefault();
      $('portableDialog').addEventListener('cancel',stop);
      try{
        const fields={token,ref,rate:shop.rate,pages:plan.pages,copies:plan.copies,sides:plan.duplex?'double':'single'};
        if(shop.strict)fields.strict=true;
        if(plan.color){fields.color=true;fields.colorRate=shop.colorRate;}
        else if(plan.duplex&&shop.duplexRate){fields.duplexRate=shop.duplexRate;fields.oddSingle=shop.oddSingle;}
        if(opt.checked)fields.file=await new Promise((resolve,reject)=>{
          const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);
        });
        const data=await send('order',fields);
        tracking={ref,token};job=data.job;paint();receipt(container);
      }catch(e){
        message.textContent=e.message==='changed'||e.message==='paused'||e.message==='limit'?t('Shop settings changed. Reload and check the price.','షాపు సెట్టింగులు మారాయి. రీలోడ్ చేసి ధర చూడండి.'):
          shop.strict?t('Cannot confirm. Retry this same pass or check with staff.','ధృవీకరణ అందలేదు. ఇదే పాస్‌తో మళ్లీ ప్రయత్నించండి లేదా సిబ్బందిని అడగండి.'):
          t('Could not confirm. Retry this same pass, or untick file sharing to send details only.','ఆర్డర్ ధృవీకరణ అందలేదు. ఇదే పాస్‌తో మళ్లీ ప్రయత్నించండి లేదా ఫైల్ ఎంపిక తీసేయండి.');
      }finally{
        $('portableDialog').removeEventListener('cancel',stop);
        submit.disabled=opt.disabled=$('portableClose').disabled=false;
      }
    });
    submit.id='submitOrder';submit.className='primary';
    if(shop.strict)container.append(node('b',required));
    container.append(info,file.size<=2097152?option:node('p',t('Over 2 MB. Bring the .pnp file separately.','2 MB మించింది. .pnp ఫైల్ విడిగా ఇవ్వండి.')),submit,message);
  }
  try{shop=await send('profile');}catch{}
  if(tracking)await check('track');
  paint();
  return {paint,pass,colorRate:shop?.colorRate||0,colorDuplex:!!shop?.colorDuplex,maxCopies:shop?.maxCopies||3,maxSides:shop?.maxSides||10,oddSingle:!!shop?.oddSingle,rate:shop?.rate??200,duplexRate:shop?.duplexRate||0,duplex:!!shop?.duplex};
}
