# PayNPrint Web · Order pilot

[Try the order workflow and test the Firebase emulators](PILOT.md) · The separate pilot uses sample PDFs, test payments and a paper-free print queue.

[Windows 11 print station with QR ordering, supervised customer release and pickup](station/README.md) · [Canon MF4150 test guide in English and Telugu](station/START-HERE.txt)

## Public calculator

[Open PayNPrint](https://www.paynprint.shop/) · [Source](https://github.com/paynprintsupport/Pay-N-Print)

PDF పేజీల సంఖ్య, కాపీలు, పేపర్ సైజు ఆధారంగా ప్రింట్ ఖర్చు లెక్కించవచ్చు. ఫైల్ మీ పరికరంలోనే ఉంటుంది. ధరలు నమూనా కోసం మాత్రమే. ఆర్డర్లు, చెల్లింపులు, ఆటోమేటిక్ ప్రింటింగ్ అందుబాటులో లేవు.

The public Telugu and English calculator counts PDF pages in the browser. It uses sample black-and-white rates. Two-sided estimates round up the sheet count for each copy. The default build accepts no online orders, payments or PDF uploads.

## Windows 11లో పరీక్షించండి

1. ప్రాజెక్ట్ డౌన్‌లోడ్ చేసి, package.json ఉన్న ఫోల్డర్‌లో Terminal తెరవండి.
2. Node.js 24.12+ (24.x) ఇన్‌స్టాల్ చేసి ఈ ఆదేశాలు ఇవ్వండి.

```powershell
node --version
npm.cmd ci
npm.cmd run verify
npm.cmd run dev
```

3. టెర్మినల్‌లో చూపే స్థానిక URL తెరవండి. సాధారణంగా http://127.0.0.1:5173/ వస్తుంది. ఆపడానికి Ctrl+C నొక్కండి.
4. 5 పేజీలు × 2 కాపీలు, A4, రెండు వైపులు ఎంచుకోండి. 6 కాగితాలు, 10 ప్రింట్లు, ₹20 అంచనా రావాలి. తెలుగు, English రెండింటిలో పరీక్షించండి. నమూనా PDFలో ఒక పేజీ ఉంటుంది.
5. సైట్‌లోని ప్రింట్ బటన్ ఖర్చు అంచనా పేపర్‌ను మాత్రమే బ్రౌజర్‌ ప్రింట్ డైలాగ్‌కు పంపుతుంది. కస్టమర్ PDF ఆటోమేటిక్‌గా ప్రింట్ కాదు.

## Build and preview

Use Node.js 24.12 or newer in the 24.x series. Run `npm ci` followed by `npm run verify`. Run `npm run preview` to serve the compiled site on your computer.

Vercel builds from the repository root and serves `dist/`. Check the preview before merging to main. Verify that the calculator opens in Telugu, switching to English keeps the estimate and a five-page PDF with two double-sided A4 copies displays 10 printed sides, 6 sheets and ₹20. Leave both Firebase feature flags off for the public calculator. Keep the existing Razorpay file separate from the web build. Never commit private keys, local environment files or customer documents.

| Path | Purpose |
|---|---|
| index.html, src/style.css, src/text.js | Telugu / English pages and responsive styles |
| src/main.js, src/pricing.mjs | Local PDF counting, estimates, device-only history of up to 20 entries |
| public/ | Printer illustration, sample PDF, brand mark and notices |
| vercel.json | Vite workflow and response headers |
| tests/pricing.test.mjs | Calculation tests run on every build |
| src/cloud.js | Optional Google sign-in, Firestore requests, staff actions and PDF storage |
| firebase.json, firestore.rules, storage.rules | Rules for a dedicated test project |
| tools/firestore-check.mjs | Local emulator checks only |

## Optional Firebase development

Use a separate sandbox for test data. Do not apply this project's default-deny rules over a shared database. The Firestore rules were tested locally. Live Google sign-in, authentication redirects, cloud writes and Storage access still require verification.

1. In https://console.firebase.google.com/ select an authorized PayNPrint test project or create a dedicated one. Register a Web app. Enable Google sign-in and configure only the authorized test host under Authentication → Settings → Authorized domains. Add localhost for local development if needed.
2. Create Firestore in production mode in the approved region. Review firestore.rules, then deploy only those rules to the dedicated test project through the Firebase console or Firebase CLI. Check the active project ID before publishing. The supplied rules only allow Google users with a verified email. Staff enrollment is manual in the Firebase console. After signing in once, use the user's verified Auth UID as the document ID under pnpStaff with a boolean active set to true. Never allow self-enrollment.
3. Copy .env.example to .env.local. Supply only the four public Firebase Web fields from Project settings. VITE_ values are visible to visitors. Never paste service account keys, payment secrets, OTPs or passwords there. Change VITE_ENABLE_REQUESTS to true only for an authorized test environment. Restart the dev server. Rebuild after changes. Leave VITE_ENABLE_PDF_UPLOAD false and the bucket blank. With uploads off, sending an online request shares the email and estimate settings only. Franchise enquiries store one town and email per account.
4. Use synthetic accounts and sample data to test owner, second customer and staff access. Confirm the price table in src/pricing.mjs agrees with firestore.rules. Orders are requests only. Staff must check any file and payment themselves before printing. A submitted request does not prove payment or file integrity.
5. Storage is optional and unverified. Before enabling it, review billing, retention and deletion, authenticated download protections, CORS, validation and scanning, App Check, throttling and staff procedures. Review storage.rules and any cross-service permissions. Add server-side verification of file presence and contents. The current client can request a status change without proof that bytes exist. No automatic printer or payment service consumes these states.
6. Before production, review commercial hosting, pricing, privacy and support, retention, abuse controls, payment verification and the Windows agent. Never connect the existing payment code or a printer to unverified Firestore requests.

### Local Firestore rules test

Run in a disposable copy with Node.js 24, Java compatible with your Firebase emulator and the Firebase CLI. No live project is needed.

```powershell
npm.cmd ci
npm.cmd install --no-save --package-lock=false @firebase/rules-unit-testing@6.0.0
npx.cmd firebase-tools emulators:exec --project demo-paynprint --only firestore "node tools/firestore-check.mjs"
```

Expected permission-denied log lines are part of negative tests. The final line begins with PASS. Tested using Firestore emulator 1.19.8 with Java 21. More recent emulator releases can require newer Java.
