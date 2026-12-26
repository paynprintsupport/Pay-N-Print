# PayNPrint Web · Calculator and Print ATM demo

[Open PayNPrint](https://www.paynprint.shop/) · [Source](https://github.com/paynprintsupport/Pay-N-Print)

PDF పేజీల సంఖ్య, కాపీలు, పేపర్ సైజు ఆధారంగా ప్రింట్ ఖర్చు లెక్కించవచ్చు. ఫైల్ మీ పరికరంలోనే ఉంటుంది. ధరలు నమూనా కోసం మాత్రమే. ఆర్డర్లు, చెల్లింపులు, ఆటోమేటిక్ ప్రింటింగ్ అందుబాటులో లేవు.

The public Telugu and English calculator counts PDF pages in the browser. It uses sample black-and-white rates. Two-sided estimates round up the sheet count for each copy. The default build accepts no online orders, payments or PDF uploads.

## Public Print ATM demo

Choose **ప్రింట్ డెమో** or **Try print demo** on the [calculator](https://www.paynprint.shop/). The [demo](https://www.paynprint.shop/demo) opens with an A4 sample. Try three pages, two copies and both sides. The estimate is ₹12 for six printed sides on four sheets. The demo charges ₹0.

Choose **Start demo order**, **Practice paper refill**, **Simulate refill** and **Check test sheets**. Enter four, then use the six digits on the ticket to complete pickup. A second exercise offers a two-minute release. Neither exercise sends an order, uploads a PDF or contacts a printer.

Choose **Try a payment delay · ₹0** or **చెల్లింపు ఆలస్యమైతే? · ₹0** to practise a missed confirmation. Refresh the same tab, check the demo payment and repeat the confirmation. The ticket stays out of the queue until the simulated staff action. This exercise never connects to a payment service. If session storage is available, only print settings, status and a start time are saved. A reload can recover them for up to 15 minutes. Cancellation or release clears the saved state. The PDF, filename and pickup code are never saved by this exercise.

The public branch builds a static site. The desktop app, phone pairing and staff services remain separate. Use Node 24 and npm ci, then npm run verify. The postbuild step generates dist/demo, including local PDF.js assets. Preview the built site with npm run preview and open /demo/index.html locally. Vercel also serves /demo through vercel.json.

## Windows 11లో పరీక్షించండి

1. ప్రాజెక్ట్ డౌన్‌లోడ్ చేసి, package.json ఉన్న ఫోల్డర్‌లో Terminal తెరవండి.
2. Node.js 24.12+ (24.x) ఇన్‌స్టాల్ చేసి ఈ ఆదేశాలు ఇవ్వండి.

```powershell
node --version
npm.cmd ci
npm.cmd run verify
npm.cmd run preview
```

3. టెర్మినల్‌లో చూపే స్థానిక URL తెరవండి. సాధారణంగా http://127.0.0.1:4173/ వస్తుంది. ఆపడానికి Ctrl+C నొక్కండి.
4. 5 పేజీలు × 2 కాపీలు, A4, రెండు వైపులు ఎంచుకోండి. 6 కాగితాలు, 10 ప్రింట్లు, ₹20 అంచనా రావాలి. తెలుగు, English రెండింటిలో పరీక్షించండి. నమూనా PDFలో ఒక పేజీ ఉంటుంది.
5. సైట్‌లోని ప్రింట్ బటన్ ఖర్చు అంచనా పేపర్‌ను మాత్రమే బ్రౌజర్‌ ప్రింట్ డైలాగ్‌కు పంపుతుంది. కస్టమర్ PDF ఆటోమేటిక్‌గా ప్రింట్ కాదు.
