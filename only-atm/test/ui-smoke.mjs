import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(process.cwd()+'/package.json');
const {chromium}=require('playwright');
const root=resolve('public');
let state='quoted', amountPaise=400, totalSheets=2, stationReady=false, paymentReady=false;
const order=()=>({id:'test-order',status:state,amountPaise,totalSheets,printedSheets:state==='completed'?totalSheets:0,gatewayId:'order_demo',keyId:'rzp_test_fake'});
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/atm'){
    res.setHeader('content-type','application/json');
    return res.end(JSON.stringify({shopName:'Mahesh Xerox',paperSize:'A4',maxPagesPerFile:50,ratesPaise:{bw:200,colour:1000},availability:{state:stationReady?'ready':'offline',printerReady:stationReady,converterReady:stationReady,colourReady:stationReady,uploadReady:stationReady,paymentTestConfigured:paymentReady,fileMode:'server'}}));
  }
  if(url.pathname==='/api/jobs'){
    let body='';for await(const chunk of req)body+=chunk;
    const op=url.searchParams.get('op');const input=JSON.parse(body);
    let data;
    if(op==='create')data={id:'test-order',accessToken:'test',uploadUrl:'http://127.0.0.1:'+server.address().port+'/convert',uploads:[{ticket:'mock'}]};
    if(op==='quote'){totalSheets=input.files[0].copies*2;amountPaise=totalSheets*(input.files[0].mode==='colour'?1000:200);state='quoted';data=order();}
    if(op==='checkout'){state='awaiting_payment';data=order();}
    if(op==='state'){if(input.callback)state='queued';data=order();}
    res.setHeader('content-type','application/json');return res.end(JSON.stringify(data));
  }
  if(url.pathname==='/convert'){for await(const _ of req){};res.setHeader('content-type','application/json');return res.end(JSON.stringify({name:'sample.pdf',proof:'test',pages:2}));}
  const path=url.pathname.startsWith('/print')?'/atm/print.html':url.pathname;
  try{const data=await readFile(root+path);res.setHeader('content-type',path.endsWith('.mjs')?'text/javascript':path.endsWith('.css')?'text/css':'text/html');res.end(data);}catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,...(process.env.PNP_CHROMIUM_EXECUTABLE?{executablePath:process.env.PNP_CHROMIUM_EXECUTABLE}:{}),args:["--no-sandbox"]});
try {
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('https://checkout.razorpay.com/v1/checkout.js',r=>r.fulfill({contentType:'application/javascript',body:'window.Razorpay=class{constructor(options){this.options=options}open(){this.options.handler({razorpay_order_id:"order_demo",razorpay_payment_id:"pay_demo",razorpay_signature:"mock"})}}'}));
 await page.goto('http://127.0.0.1:'+server.address().port+'/print/mock');
 await page.getByText('Mahesh Xerox').waitFor();await page.locator('#lang').click();
 assert.equal(await page.locator('#files').isDisabled(),true);
 assert.match(await page.locator('#availabilityTitle').innerText(),/offline/);
 stationReady=true;await page.locator('#checkAvailability').click();
 await page.waitForFunction(()=>!document.querySelector('#files').disabled);
 await page.locator('#files').setInputFiles({name:'sample.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-demo-only')});
 await page.locator('#upload').click();await page.locator('#optionsPanel').waitFor({state:'visible'});
 await page.locator('#optionsList input').fill('2');await page.locator('#optionsList select').selectOption('colour');
 await page.locator('#quote').click();await page.locator('#paymentPanel').waitFor({state:'visible'});
 assert.match(await page.locator('#amount').innerText(),/40\.00/);
 assert.equal(await page.locator('#pay').isDisabled(),true);
 paymentReady=true;await page.locator('#checkAvailability').click();
 await page.waitForFunction(()=>!document.querySelector('#pay').disabled);
 
 await page.locator('#pay').click();await page.getByText('Payment verified; waiting for printer.').waitFor();
 state='printing';await page.locator('#refresh').click();await page.getByText('Printing in progress…').waitFor();
 state='completed';await page.locator('#refresh').click();await page.locator('#nextCustomer').waitFor({state:'visible'});
 
 await page.locator('#nextCustomer').click();await page.locator('#uploadPanel').waitFor({state:'visible'});
 assert.equal(await page.locator('#files').inputValue(),'');assert.deepEqual(errors,[]);
 console.log('PASS: offline upload and unconfigured payment blocked, mobile file upload, copy/colour quote, mock checkout, queued, printing, completion and next customer; no JS errors');
} finally {await browser.close();server.close();}
