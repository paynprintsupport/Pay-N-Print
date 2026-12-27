# PayNPrint Web · Calculator and Print ATM demo

## Counter pickup pass  /  కౌంటర్ పికప్ పాస్

1. Open https://www.paynprint.shop/demo or the offline HTML. Choose a sample PDF,
   check the page selection and copies, then choose Create pickup pass.
2. Download the .pnp file, copy its long opening code and save the private PNG.
   Give the file and opening code separately to trusted staff. Keep the six-digit
   pickup code to yourself until collection. Close the dialog on a shared device.
3. In Station 1.9 on the operator PC select Open .pnp file. Enter the long code,
   check the reference and settings, then choose Add to counter queue.
4. Select Review pages, then Simulate print for a paperless test. Confirm pickup
   using the six digits on the private pass. Remove the downloaded test files.

The website does not send an order or take payment. A pass cannot confirm
payment or identity. Anyone with the file and opening code can read the job.
Use samples only. Check for earlier output manually after restarting the station.
The running station rejects a repeated reference until it exits. Jobs expire
30 minutes after creation or the last qualifying state change. A new pass gets a new reference.
Save for Windows still makes the older preview file without a pickup code.

1. నమూనా PDF ఎంచుకుని పికప్ పాస్ తయారు చేయండి. .pnp ఫైల్, పాస్ చిత్రం సేవ్ చేయండి.
2. ఫైల్, పొడవైన కోడ్ నమ్మకమైన సిబ్బందికి వేరువేరుగా ఇవ్వండి. ఆరు అంకెలు మీ దగ్గరే ఉంచుకోండి.
3. ఆపరేటర్ కంప్యూటర్‌లో .pnp తెరిచి నంబర్ చూసి క్యూలో చేర్చండి. ప్రింట్ పరీక్ష చేయండి.
4. తీసుకునేటప్పుడు ఆరు అంకెల కోడ్ చెప్పండి. పాస్ చెల్లింపుకు రుజువు కాదు.
   స్టేషన్ మళ్లీ ప్రారంభించిన తర్వాత ఇదివరకే ప్రింట్ అయిందేమో సరిచూడండి.

## Select pages  /  పేజీలు ఎంచుకోండి

On the calculator, choose an A4 PDF and **Prepare A4 PDF**. Keep the tab open until the file appears in the new tab. The transfer uses a one-time same-origin browser channel. No file is uploaded.

Choose a PDF up to 10 MB and 1,000 pages. Try 2, 4-6 for pages 2, 4, 5 and 6.
Review the preview. Use up to 3 copies and 10 printed sides including copies.
Download A4 PDF saves a black-and-white image PDF without a password.
Print it once. For both sides use long-edge flip and keep the blank pages between copies.
Use the original for future edits. Delete downloaded files from shared devices.

10 MB, 1,000 పేజీల వరకు ఉన్న PDF తెరవండి. 2, 4-6 ఇస్తే 2, 4, 5, 6 పేజీలు వస్తాయి.
మూడు కాపీల వరకు ఎంచుకోవచ్చు. కాపీలతో కలిపి 10 పేజీలకు మించకూడదు.
A4 PDF డౌన్‌లోడ్ చేస్తే పాస్‌వర్డ్ లేని నలుపు తెలుపు PDF వస్తుంది.
అన్ని కాపీలు అందులోనే ఉంటాయి. ప్రింట్ చేసేటప్పుడు 1 కాపీ ఎంచుకోండి.
రెండు వైపులా అయితే పొడవాటి అంచున తిప్పండి. మధ్యలో ఖాళీ పేజీలను ఉంచండి.


[Open PayNPrint](https://www.paynprint.shop/) · [Source](https://github.com/paynprintsupport/Pay-N-Print)

PDF పేజీల సంఖ్య, కాపీలు, పేపర్ సైజు ఆధారంగా ప్రింట్ ఖర్చు లెక్కించవచ్చు. ఫైల్ మీ పరికరంలోనే ఉంటుంది. ధరలు నమూనా కోసం మాత్రమే. ఆర్డర్లు, చెల్లింపులు, ఆటోమేటిక్ ప్రింటింగ్ అందుబాటులో లేవు.

The public Telugu and English calculator counts PDF pages in the browser. It uses sample black-and-white rates. Two-sided estimates round up the sheet count for each copy. The default build accepts no online orders, payments or PDF uploads.

## Public Print ATM demo

Choose **ప్రింట్ డెమో** or **Try print demo** on the [calculator](https://www.paynprint.shop/). The [demo](https://www.paynprint.shop/demo) opens with an A4 sample. Try three pages, two copies and both sides. The estimate is ₹12 for six printed sides on four sheets. The demo charges ₹0.

Choose **Start demo order**, **Practice paper refill**, **Simulate refill** and **Check test sheets**. Enter four, then use the six digits on the ticket to complete pickup. A second exercise offers a two-minute release. Neither exercise sends an order, uploads a PDF or contacts a printer.

Choose **Try a payment delay · ₹0** or **చెల్లింపు ఆలస్యమైతే? · ₹0** to practise a missed confirmation. Refresh the same tab, check the demo payment and repeat the confirmation. The ticket stays out of the queue until the simulated staff action. This exercise never connects to a payment service. If session storage is available, only print settings, status and a start time are saved. A reload can recover them for up to 15 minutes. Cancellation or release clears the saved state. The PDF, filename and pickup code are never saved by this exercise.

The public branch builds a static site. The desktop app, phone pairing and staff services remain separate. Use Node 24 and npm ci, then npm run verify. The postbuild step generates dist/demo, including local PDF.js assets. Preview the built site with npm run preview and open /demo/index.html locally. Vercel also serves /demo through vercel.json.

## Try the station inbox

Open the [English sample](https://www.paynprint.shop/demo?lang=en&inbox=1) or [తెలుగు నమూనా](https://www.paynprint.shop/demo?lang=te&inbox=1). Review all three pages, then choose **Finish paperless test**. Two duplex copies use four A4 sheets. The sample estimate is ₹12 and the charge is ₹0. On the public site and in the standalone HTML, this is an independent built-in sample. It does not transmit the document in the main editor.

## Take a sample from the website to Windows

1. In the [Print ATM demo](https://www.paynprint.shop/demo), choose the three-page sample, two copies and both sides. Choose **Save for Windows**. Copy the file opening code before closing the dialog, then download the .pnp file.
2. Open **PayNPrint Station 1.9** or its offline demo. Choose **Open .pnp file**, select the download, paste the code and choose **Open preview**. Check three pages, six printed sides, four A4 sheets and the ₹12 sample estimate. No payment has been made.
3. For a paperless pickup test, open the file in the offline demo or the station's customer tab and submit the test order. The six-digit pickup code is separate from the file opening code.

Use sample documents. Keep the file and code separate. Anyone with both can read the page images. The browser does not save the opening code for recovery. Clear the clipboard and remove downloaded copies after testing. The same file can be reopened. Check the queue before submitting again.

A .pnp file carries grayscale images and A4 settings. Pickup passes also carry a reference and a check for the collection code. Keep the PNG private. The pass omits the original PDF, filename, printer, price and payment status. The receiver calculates the estimate and requires review. This is a manual file transfer, independent of the online payment pilot. No public page submits a job to Windows.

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
