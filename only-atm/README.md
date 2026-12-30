# PayNPrint Only ATM · shop accounts

Open `/atm/admin` to provision a shop. Its verified Google email grants the owner access at `/atm/shop`. One owner may manage several shops. Admins can change rates and suspend a shop or kiosk. Both switches must be on for the customer page to display. These switches control account availability. Printer readiness belongs to the agent integration.

Each creation allocates permanent shop and kiosk IDs and saves both QR destinations in one Firestore transaction. A repeated submission with the same request ID returns the existing account. Reopen the account to download either QR as PNG, or use **Print QR sheet / PDF**. Existing stickers survive price and status changes. The WhatsApp code opens the assigned phone’s chat with a prefilled message containing the kiosk URL. A customer taps **Send**. Automatic replies require a separate WhatsApp Business integration.

## Preview configuration

Use a Firebase preview project with Google sign-in enabled and a Firestore database. Add the preview hostname to Firebase Authentication’s authorized domains. Keep client access to `onlyAtmAccounts` and `onlyAtmProvisionRequests` denied. The Vercel API accesses them with the Admin SDK. On a shared database check that no overlapping wildcard rule permits client access. A separate database can be selected with `ATM_DATABASE_ID`.

Set the following in the Vercel **Preview** environment and redeploy that branch. The project root contains the Vercel API and static pages.

| Variable | Value |
| --- | --- |
| ATM_FIREBASE_PROJECT_ID | Firebase project ID |
| ATM_FIREBASE_API_KEY | Web app's public Firebase API key |
| ATM_FIREBASE_AUTH_DOMAIN | Authorized Firebase auth domain |
| ATM_FIREBASE_SERVICE_ACCOUNT | Service account JSON for the same project, stored as a sensitive server-side variable. It needs Firestore data access and Firebase Auth user-read permission. |
| ATM_SUPER_ADMIN_UIDS | Comma-separated Firebase Auth user UIDs with admin access |
| ATM_PUBLIC_ORIGIN | Stable HTTPS origin that serves this environment’s /print/ routes |
| ATM_DATABASE_ID | Optional named Firestore database. Defaults to (default). |

To bootstrap an admin, sign in with the intended Google account, then copy its UID from Firebase Authentication to the admin UID list. Redeploy to apply changed environment values. For a kiosk intended for customers, set the permanent customer origin *before* creating its account. Point preview accounts at the preview environment.

## Test

Run `npm install` then `npm test` from the repository root. The automated tests exercise the service, HTTP handler and Firestore store using a transaction-aware in-memory database and test identities. For a connected smoke test, create an account in preview, sign in as the assigned owner, download both codes, enable the shop and kiosk, then pause either switch and rescan the original web code.

A4 B&W starts at ₹2 per page in the creation form. An empty colour price disables colour pricing. The customer route displays the shop, rates, A4 size and the 50-page limit. Upload, gateway payment and print-agent dispatch are later stages.

## Only ATM V2 — QR → documents → UPI → automatic print

This branch adds the complete *integration code* for the workflow, retaining
the original permanent IDs and QR destinations. It is a staging candidate,
not an already configured/live deployment.

### Customer path

* Open the original web QR or WhatsApp QR. The WhatsApp link opens a pre-filled
  draft with the same kiosk URL; the customer must tap Send and open the link.
  A bot reply needs separate authorized WhatsApp Business Cloud API integration.
* Upload 1–10 files, max 50 MB each. The converter supports PDF; DOC/DOCX,
  XLS/XLSX, PPT/PPTX, ODT/ODS/ODP, RTF/TXT/CSV; JPEG, PNG, BMP, TIFF, WebP, GIF.
  Other extensions and locked, broken, empty or >50-page files are rejected.
  Each document is rebuilt as A4, preserving portrait or landscape and fitting
  the content. Office pagination depends on LibreOffice and available fonts.
* The customer sees actual verified pages, chooses B&W or colour and 1–20
  copies. Quotes happen server-side using the kiosk's configured paise rates.
  The initial B&W rate is ₹2; colour is unavailable until an admin sets it.
* Checkout shows Razorpay's UPI block. Verify the Razorpay account supports
  UPI and configure automatic capture. The backend checks the order,
  currency, exact total, UPI method, capture confirmation and zero refunds directly from Razorpay. The pilot adapter refuses live keys for every API operation. Reopening a checkout rechecks printer readiness.
  A screenshot, client success message or unsigned webhook cannot release a job.
* The agent claims paid jobs atomically, downloads normalized PDFs with
  signed access and verifies SHA-256. The customer's phone polls real states
  (upload percentage, conversion, awaiting payment, queued, printing, review,
  completed). Static QR stickers never change. A new visit has a new order;
  shared-device users can choose **Next customer** when the job ends.
* One agent runs per paired kiosk. In an ambiguous print fault, it holds the
  station for review rather than guessing or printing again. The owner can
  acknowledge the hold without reprinting or refunding. Actual refunds and
  paid-job fault resolution require merchant/admin handling.

### Preview configuration (do not change production first)

The Vercel app uses the Firebase settings in the previous section. Add
these variables in an isolated preview environment, never in source code
or chat. Use Razorpay **test** keys first.

| Variable | Purpose |
| --- | --- |
| ATM_RAZORPAY_KEY_ID | Razorpay test public key ID |
| ATM_RAZORPAY_KEY_SECRET | Matching sensitive key secret |
| ATM_RAZORPAY_WEBHOOK_SECRET | Independent secret configured on Razorpay webhook |
| ATM_CONVERSION_ORIGIN | Public HTTPS URL of the separate private-document converter |
| ATM_CONVERSION_KEY | Matching random secret of at least 32 characters, e.g. 32 random bytes in hex |

The webhook endpoint is `/api/payment-webhook`, subscribe to `order.paid`.
It requires the exact raw-body HMAC signature plus the server-side captured
payment lookup. Configure and test the webhook before enabling customer
payments. Browser checkout and agent polling also reconcile payments; this
is important when a customer closes the browser. A checkout that has not
settled after 30 minutes leaves the active payment queue; the webhook can
still restore a late captured payment. Do not delete unresolved paid files.
Ensure preview protection permits Razorpay and the paired agent to reach
their respective endpoints, using an isolated test hostname. Do not disable
production protection just to test.

Firestore: restrict direct client access to `onlyAtmJobs`,
`onlyAtmStations`, `onlyAtmAccounts` and `onlyAtmProvisionRequests`. All access
in this branch is via server Admin SDK. Use a separate preview database.
Payments and print claims are updated inside Firestore transactions;
do not manually reset order state or station.current.

### Conversion worker

Deploy `converter/` on a Linux service with persistent private document
storage. Build its Dockerfile, configure `ATM_CONVERSION_KEY`,
`ATM_PUBLIC_ORIGIN` (exact same origin as preview web app) and
`ATM_DOCUMENT_DIR=/documents`, provision a persistent volume owned by UID
10001. Put a TLS reverse proxy in front of the worker; permit public upload
requests only with signed tickets, limit requests and body size to 50 MB.
Use a separate restricted network with no outbound access for the conversion
container, memory/CPU/PID limits, dropped capabilities, no privileged mode,
and a private filesystem. Do not mount account credentials/host directories.
Keep LibreOffice, pillow, PyMuPDF and the base image patched; run security
and malware-handling tests before public exposure. Disable request-body
and token logs. The converter has no public file listing. A claim issues
short-lived download tickets for just its PDFs; the agent deletes those
documents after confirmed completion. Review/abandoned documents require a
retention and deletion process; never purge an unresolved paid order.
Use encrypted disk storage and backup controls appropriate for customers'
private documents. Conversion is intentionally not performed by Vercel's
serverless function, keeping file bytes off the app API.

### Windows 11 printer station

1. Install a supported Windows printer driver and SumatraPDF, and install
   Python 3. Download this branch's `agent/` folder to a private shop PC folder.
2. In the shop dashboard, select the shop and download its pairing configuration.
   Save it beside `station.py` as `station.json`. It is a machine credential;
   do not share or publish it. Set the exact Windows printer name
   (e.g. the installed Canon MF4100 series queue), actual SumatraPDF executable
   path and actual colour capability. Use a dedicated queue, not a shared manual
   queue. Use single-sided printing; verify A4 and B&W/colour with the driver.
3. Run `Setup-Windows.cmd` as administrator once, enabling the Windows
   PrintService operational log. Run `Start-Agent.cmd`. Confirm status as
   ready in the dashboard. Keep the PC, agent and printer online.
4. Confirm Windows can match the job's unique PDF document name in event 307;
   the agent counts a file only after that event and the queue returns to Normal.
   Some drivers report generic document titles or incomplete status; these
   appropriately produce review rather than pretending paper was printed.
   A Windows spool completion event does not prove paper ejected. A physical
   sensor/driver-specific telemetry would be needed for that assurance.
5. For unattended startup, configure a Windows Task Scheduler task for the
   station user's logon after completing the physical pilot. Do not run
   multiple agents for the same printer.

### Verification and go-live gate

`npm ci && npm test` covers provisioning, persistence, quote validation,
signed file proofs, unauthorized access, concurrent checkout and claims,
UPI capture verification, webhook signing, offline printers, late payments
and print review. Test converter with `cd converter && python -m unittest -v
test_converter.py` (install requirements plus test transport first). Optional mobile-browser smoke test: install Playwright and its Chromium
locally, then run `node only-atm/test/ui-smoke.mjs`. It uses mocked checkout
and transport, not a real charge or printer. These
tests use mock gateway and Firestore transaction doubles; they do not charge
money or control a physical printer.

Before production:
1. Configure a preview Firebase database and deploy the isolated branch.
2. Run the converter and test 1, 50 and 51 PDF pages, Word, Excel, PowerPoint,
   JPEG and PNG, mixed orientations, fonts, copies and grayscale/colour.
3. Verify real Razorpay **test mode** UPI: a valid captured payment, an
   unsuccessful payment, delayed webhook, and repeated notification.
4. Pair the actual Windows 11 Canon printer: print one sheet, multiple files,
   printer offline/paper jam, loss of internet and restart after claim.
   Confirm no unpaid printing and no duplicate payment/printing.
5. Add owner order history, support/refund handling, monitoring and retention
   cleanup; verify isolated converter security/load and supported printer
   telemetry before nationwide scale. Only then switch to live credentials,
   point the permanent QR origin at the intended public domain and roll out.

Do not change the permanent origin of already-printed static QR stickers if
they are in customer use. The existing production site was not replaced.

## 2.1 no-VPS pilot (relay mode)
In Preview only, set ATM_FILE_MODE=relay and a newly generated cryptographic 32-byte key as 64 hex characters in the sensitive ATM_RELAY_KEY environment variable. No Vercel Blob or external VPS is required. Firestore temporarily stores encrypted 512 KiB chunks (10 MiB per file, 25 MiB per order; 1–10 files). The paired Windows PC pulls them, normalizes each file to A4 with PyMuPDF/Pillow/LibreOffice, and reports trusted page counts (1–50). Only then can the customer quote and open a test UPI checkout. The verified captured payment is required before print dispatch. Preview and relay mode both refuse live Razorpay keys.

Install Python 3.11+, LibreOffice, and SumatraPDF, run Setup-Windows.cmd once as admin for the Windows event log, then run Setup-Converter.cmd and Start-Agent.cmd under a restricted standard user. The paired configuration includes both executable paths. Use only non-sensitive sample documents during this pilot; Office conversion requires additional sandboxing and testing before production. Source chunks are removed after conversion or cancellation; if offline, cleanup waits for station reconnect. Successful print removes local PDFs. Abandoned, expired, and uncertain paid PDFs may remain in the restricted spool directory and must be reviewed/securely purged by the operator; never automatically delete a potentially paid document. Do not expose the station folders or credentials.

Use a dedicated least-privilege Firebase backend service account in Preview, client deny-all Firestore rules, server-only secrets, and the exact authorized Firebase sign-in domain. Do not use a broad default admin key. The Firebase free quota and temporary Firestore relay are for small pilot tests, not a national commercial rollout. Add capacity, automated retention, abuse protection, and monitoring before real customers. Windows event log 307 is confirmation from the spooler, not a physical paper sensor. /atm/status shows deployment configuration presence, not actual connectivity.

### Restricted-login preview (2.2)
Alternative to a service-account JSON: server-only Firebase email/password identity, stored in Preview-scoped secrets. The exact backend UID is granted only five ATM collections by Firestore Security Rules (see firestore-preview.rules). The web UI continues to require verified Google sign-in for operators, and rejects password identities. The Firebase provider also technically enables external email/password account creation; such accounts get no database access and cannot use the operator API. This is a test pilot, not a production deployment. Use a properly managed workload identity and commercial hosting for production.

Live pilot verification (30 Dec 2026 IST): restricted backend account provisioned and UID-scoped rules published; real Firestore atomic create/read/delete probe succeeded. Bootstrap and temporary probe endpoints removed. Google sign-in and UID-based Super Admin configuration, live sample kiosk, Windows printing, and test Razorpay payment remain to verify.
