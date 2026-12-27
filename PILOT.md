# PayNPrint order pilot

This test workflow is separate from the public calculator. It never calls a printer driver. Only the browser demo and local Firebase emulators have been exercised. Use sample documents.

## డెమోను పరీక్షించండి

1. పేజీలో **నమూనా వాడండి** ఎంచుకోండి. 5 పేజీలు, 2 కాపీలు, A4, రెండు వైపులు ఎంచుకుంటే ₹20 అంచనా, 6 కాగితాలు కనిపిస్తాయి.
2. **టెస్ట్ ఆర్డర్ సృష్టించండి** నొక్కి, **డెమో చెల్లింపు · ₹0** ఎంచుకోండి.
3. **సిబ్బంది** విభాగంలో **క్యూకి పంపండి** నొక్కండి. ఆపై **ప్రింట్ పరీక్ష**, **అందుకున్నట్లు నమోదు** ఎంచుకోండి.
4. **కస్టమర్** విభాగంలో స్థితి చూడండి. బ్రౌజర్ డెమోలో PDF బయటకు వెళ్లదు. పేజీ రీలోడ్ చేస్తే డెమో ఆర్డర్లు తొలగిపోతాయి.

## Three ways to test

| Mode | How it works | Data and payments |
| --- | --- | --- |
| Offline or Vercel preview | Both roles are simulated in one tab. Use sample PDF → Create test order → Simulate payment → Staff → Release to queue → Simulate print → Mark collected. | Memory only. No server writes. ₹0 charged. |
| Local Firebase emulators | Sign in with synthetic Google accounts. Switch roles to exercise both accounts. An independent Node worker checks the queue every five seconds. | Test documents in local Firestore. Simulated checkout. |
| Private Firebase test project | Google sign-in with server-side UID allowlists. Staff and customer use separate accounts. Requires explicit configuration. | Sends a sample PDF with consent. A mock checkout or Razorpay Test Mode can be selected. No live keys. |

Keep the legacy calculator's VITE_ENABLE_REQUESTS and VITE_ENABLE_PDF_UPLOAD off. Those unrelated, earlier request screens use a different data model. The pilot never consumes their records. Do not connect an older physical print agent to this pilot.

## Local run on Windows 11

In the repository root with Node 24.12+ in the 24.x series, run the following in PowerShell.

```powershell
npm.cmd ci
npm.cmd run verify
npm.cmd run offline
npm.cmd run dev
```

Open http://127.0.0.1:5173/pilot.html or the generated offline/PayNPrint-Order-Demo.html. The browser demo has no account security and must never store real orders. The regular production build excludes pilot.html. A Vercel Preview build includes the demo when VERCEL_ENV is preview. The API returns 404 by default, including in production.

## Local Firebase test

Use Java 21, Node as above and Firebase CLI 14.27.0. The CLI downloads emulator components on the first run. Stop the dev server first. From the repository root run the following in the first terminal.

```powershell
npx.cmd firebase-tools@14.27.0 emulators:start --only auth,firestore --project demo-paynprint
```

Run this in a second terminal.

```powershell
npm.cmd run pilot
```

Open http://127.0.0.1:5173/pilot.html and choose Test customer. Select the sample and consent to local processing. After staff release, allow up to 15 seconds or click Refresh. The agent reports SIMULATED. Ctrl+C stops the pilot and agent. Stop the emulators in the first terminal. With both stopped, this isolated integration check starts its own emulators.

```powershell
npx.cmd firebase-tools@14.27.0 emulators:exec --only auth,firestore --project demo-paynprint "node tools/check-pilot.mjs"
```

The automated check exercises the actual Auth and Firestore emulators, the pilot HTTP handler and a separate dry-run agent. Razorpay API responses are fixtures. The test makes no real merchant requests.

## Station inbox

The connected inbox is an optional paperless route. The public demo and standalone HTML have no connection to the sandbox. Configure only a dedicated test environment. A single station token is scoped to this sandbox. It grants access to all released, explicitly opted-in samples there. This is not multi-shop routing.

For a local trial, start the Auth and Firestore emulators as described above. Build the matching Windows executable in the station directory. From the repository root, start both processes from the same PowerShell session. The command creates a temporary random credential in memory. It never prints the value.

~~~powershell
$env:PNP_STATION_TOKEN = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
$env:PNP_STATION_ORIGIN = "http://127.0.0.1:5173"
try {
  Start-Process -FilePath .\station\PayNPrint-Station.exe
  node tools/local-pilot.mjs --manual
} finally {
  Remove-Item Env:PNP_STATION_TOKEN, Env:PNP_STATION_ORIGIN -ErrorAction SilentlyContinue
}
~~~

1. Once the local web server is ready, open the operator's **Station inbox**. It should be listening. If it shows the built-in sample, check the station launch configuration.
2. In the local pilot choose Test customer, select the five-page sample and two duplex copies on A4. Check the two consent boxes for the test server and the receiving station. The second option appears only for A4 with up to three copies and ten printed sides.
3. Create the test order and simulate payment. Switch to staff and release it. The station should receive the PDF automatically. Check the order number, five pages, six sheets and ₹20 sample estimate. View each page, finish the test, then refresh the pilot and mark the order collected.
4. Stop both local processes and emulators when finished. Use samples only. The server cannot prove a human has read every page. The preview controls track which pages the client displayed.

A private hosted pilot requires an authorized HTTPS sandbox origin and matching server and device PNP_STATION_TOKEN values, distinct from PNP_AGENT_TOKEN. Use 32 random bytes encoded in hexadecimal, stored only in a secret manager. Set PNP_STATION_ORIGIN on the station, never take it from an order. Review the stationReady / expires index before use. Do not disable preview protection. Use the emulator if protected hosting blocks the station.

An opted-in order is excluded from the old dry-run worker. A transaction reserves a released job for one session. A ten-minute lease allows recovery after disconnection. A stale session cannot finish a reassigned job. Retrying completion on the same session preserves the final state. The server verifies the PDF digest and page count and deletes the payload on confirmed simulation. The desktop also checks the digest, size, A4 pricing and sheet count. No gateway credentials, customer accounts or pickup PINs enter the station response.

## Private test configuration

Use a dedicated, access-controlled Firebase sandbox. Keep all emulator variables absent in a hosted environment. The API checks Firebase ID tokens, requires a verified Google identity, and grants staff access only by UID. Keep staff and customer UIDs distinct. The demo role switch does not grant server permissions.

- Enable Google sign-in, authorize the exact preview host and review the Firestore indexes in firestore.indexes.json. Use a dedicated default Firestore database with client access denied for pilotOrders and pilotFiles. The repository rules deny those paths by default. Do not replace a shared project's rules. The pilot does not use Firebase Storage.
- Configure separate, narrowly scoped **preview-only** server variables in the intended test project. PNP_PILOT_MODE=firebase, PNP_PROJECT_ID, PNP_WEB_KEY, PNP_WEB_APP_ID, PNP_ADMIN_JSON, PNP_TESTER_UIDS, PNP_STAFF_UIDS and PNP_AGENT_TOKEN. The two lists are comma-separated verified Auth UIDs. Use a dedicated server identity with only the required Firestore and Auth verification rights. Store its service-account JSON only in a secret manager. Never put credentials in repository files, browser bundles, logs or chat.
- Set VITE_PNP_SERVER=true only on the intended test branch and rebuild. By default the browser simulation works without these variables. The backend exposes public web-app identifiers only. Keep custom production domains on the calculator.
- Use PNP_GATEWAY=demo initially. For a separate merchant sandbox set PNP_GATEWAY=razorpay-test plus server variables RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET from Test Mode. The key ID must have the test prefix. Use the provider's test instruments only. Checkout uses the stored server order, signature verification, and captured INR payment verification. The Check payment action can recover an interrupted callback. An uncertain order creation needs operator reconciliation to avoid duplicates. Do not retry it by creating another order.
- A device needs only PNP_PILOT_ORIGIN and its dedicated random PNP_AGENT_TOKEN of at least 32 characters. Use a private HTTPS test origin accessible to the device. Protected preview hosts may reject unauthenticated devices. Keep deployment protection on and use the local emulator test when access is unavailable. Run npm run agent:once or npm run agent:watch. The worker never downloads PDFs. The API checks the document and removes its payload in the same transaction as the simulation. The worker cannot drive a physical printer.
- The server limits sample files to 512 KiB, 100 pages and 20 copies. It uses separate private Firestore documents for payloads and orders. Cancelled and simulated PDFs are removed immediately. Orders expire from the UI after 24 hours. **Expiry alone does not delete stored data.** Before a hosted test, configure and verify Firestore TTL on expireAt for both collections or arrange an equivalent cleanup process. Check charges before enabling cloud resources.
- The board shows the latest 100 matching records before expiry and payment-mode filtering. Use one gateway mode per project. For production, review document scanning, rate limits, pickup identity, account lifecycle, retention and recovery, billing, webhook reconciliation, refunds, and device fault handling. A PDF parse is not a malware scan.

## Delayed payment notifications in a private sandbox

The optional receiver at `POST /api/razorpay-test` is off by default and in production. The local emulator test sends signed synthetic requests to the same handler and uses a fixture for the provider API. Run the emulator check above to test missed callbacks, overlapping deliveries and a browser callback arriving at the same time.

For a separate authorized Test Mode integration, use the dedicated preview sandbox described above. Set `PNP_RAZORPAY_TEST_WEBHOOK_SECRET` to a random secret of at least 16 characters distinct from the API secret. Use that value only for the Test Mode webhook. Subscribe to `payment.captured` and `order.paid`. Keep preview protection enabled. If delivery is blocked, continue testing locally until an approved route for signed events exists. No deployed webhook or actual Razorpay delivery is assumed.

The receiver checks the signature over the original request bytes, resolves exactly one server-bound order, and fetches the payment with the test account. It compares order ID, payment ID, paise amount, currency, capture and refund status before recording a payment. The payment ID on the order is the duplicate guard across event IDs. It also protects the manual status check and browser callback. No event body, payment details or event header is added to the public order. The print queue still requires staff release.

A 204 response acknowledges a recorded, duplicate, expired or unrelated event type. Missing or ambiguous bindings, inconsistent payments and provider outages return errors for review or retry. Investigate failed deliveries in the sandbox. This cannot recover an order creation timeout before an external ID was saved. It does not handle subsequent refunds, disputes or settlements.

## References

- [Firebase ID token verification](https://firebase.google.com/docs/auth/admin/verify-id-tokens)
- [Firebase Authentication emulator](https://firebase.google.com/docs/emulator-suite/connect_auth)
- [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions)
- [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/)
- [Razorpay payment events](https://razorpay.com/docs/webhooks/payments/)
- [Razorpay Standard Checkout](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/)

### Runtime compatibility

The preview uses Node 24 with Firebase Admin 13.10.0. Keep the uuid 11.1.1 override for its Google client dependencies. The build runs an API import check with CommonJS loading of ES modules disabled because the hosted function failed to start with the original Firebase Admin 14.7.0 dependency chain. Repeat the emulator and preview API checks after any version change.

## Station 1.9 payment rechecks

The private test API fetches the bound Razorpay test payment again before staff release,
agent simulation, delivery to the station inbox and completion of the inbox review.
The order, charge, document, settings and amount must still match at commit.
If a lookup fails, the action fails and the operator can retry later.
A mismatched or refunded payment pauses the order and revokes its inbox claim.
Staff can use **Recheck payment** to verify the same charge again. A resumed paid
order still needs release. A resumed queued order requires a fresh claim.
A completed or collected order is never reprinted by this check.

These checks run only in the private pilot. The file-based pickup pass carries no
payment assertion. It requires a separate operator import. The public calculator
does not connect to a payment provider or a station.
