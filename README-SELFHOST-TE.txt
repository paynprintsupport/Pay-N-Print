PAYNPRINT ATM 3.0.0 — WINDOWS SELF-HOST SETUP
=================================================
ఈ ప్యాకేజీ ఒక షాప్ PCలో ఆటోమేటిక్ ప్రింటింగ్ పరీక్ష కోసం. కొత్త Vercel plan/VPS అవసరం లేదు.
సిస్టమ్ స్థితి: http://127.0.0.1:8787/atm/status
Public website target: https://paynprint.shop
ఈ ప్యాకేజీని చెల్లింపులతో LIVE చేయకముందు కింది పరీక్షలు తప్పనిసరి.

1. Windows 11 x64 PCలో ZIPని private folder (ఉదా. C:\PayNPrintServer)లో Extract All చేయండి.
   పాత Preview Agentను ఆపండి; unresolved print/payment job ఉంటే పరిష్కరించండి.
   కొత్త Server / Test / Live డేటా మరియు కొత్త Agent config పాత డేటాకు వేరు.
   Windows printer driver, SumatraPDF మరియు LibreOffice official installers అవసరం.
   Server runtime Node.exe bundled. Network / database portను ఇంటర్నెట్‌కు తెరవవద్దు.

2. 1-CONFIGURE-SERVER.cmd రన్ చేయండి. Notepadలో private server.env తెరుస్తుంది.
   Firebase consoleలో Google sign-in enabled web app:
   ATM_FIREBASE_PROJECT_ID / ATM_FIREBASE_API_KEY / ATM_FIREBASE_AUTH_DOMAIN
   ATM_SUPER_ADMIN_UIDS = Firebase Authenticationలో authorized Google account UID మాత్రమే.
   Authorized domains: localhost, 127.0.0.1 (అవసరమైతే), atm-test.paynprint.shop,
   paynprint.shop, www.paynprint.shop. Web app public config మాత్రమే కావాలి;
   Firebase service account JSON లేదా Firestore credentials అవసరం లేదు.
   Firestore preview డేటా ఉపయోగించబడదు. SQLite స్థానికంగా ఉంటుంది.
   PNP_PAYMENT_MODE=test అలాగే ఉంచండి.
   Razorpay TEST keys & separate test webhook secretని మీ PCలో మాత్రమే పేస్ట్ చేయండి.
   మీ password, API secret, tunnel tokenలను ChatGPT లేదా ఈమెయిల్‌లో షేర్ చేయవద్దు.

3. 2-START-SERVER.cmd రన్ చేసి విండో తెరిచి ఉంచండి.
   3-OPEN-LOCAL-DASHBOARD.cmd ద్వారా Status చూడండి.
   http://localhost:8787/atm/admin లో Google sign-in చేయండి.
   Mahesh Xerox shop account create చేయండి. Colour price పెట్టకపోతే colour unavailable.
   Both shop & kiosk activate చేయండి. QR code test hostnameకు వెళుతుంది.
   Download station.json. కొత్త Agent EXEని public\atm\downloads\ లో కనుగొనండి;
   దాన్ని వేరే private folderకి కాపీ చేసి run చేయండి. Menu 1: connect, select station.json,
   actual Canon queue, SumatraPDF, LibreOffice paths. Menu 2: physical one-sheet test.
   Menu 3: start Agent. ప్రారంభ పరీక్షలో Server & Agent ఒకే Windows PCలో నడుస్తాయి. ఇతర షాప్ PCల కోసం pairing downloadలో remote ఎంపిక చేయండి; HTTPS ద్వారా serverకి కనెక్ట్ అవుతుంది.
   Verification: shop dashboardలో station Ready. పాత Preview configను వాడవద్దు.
   Agent executable unsigned; verify the supplied SHA256 and normal security checks.

4. Cloudflare Free named Tunnel:
   https://dash.cloudflare.com/ లో sign in; add existing paynprint.shop domain, Free plan.
   Cloudflare DNS importలో A/AAAA/CNAME, MX, TXT, verification, mail recordsను Hostinger
   original DNSతో సరిపోల్చండి. Nameserver changes ముందు complete export/rollback record ఉంచండి.
   Domain Cloudflareలో active అయిన తర్వాత Cloudflare One / Networks / Tunnels లేదా
   Zero Trust -> Networks -> Connectors -> Cloudflare Tunnels లో named tunnel సృష్టించండి.
   Windows cloudflared official installer వాడండి; dashboard generated installation commandని
   Windows administrator consoleలో మీరే execute చేయండి (secret token share చేయవద్దు).
   First published application "atm-test.paynprint.shop" -> HTTP -> 127.0.0.1:8787.
   Only that port, no remote desktop/admin service. Do not use Quick Tunnel in live deployment.
   Verify from mobile data: https://atm-test.paynprint.shop/atm/status
   Set Cache Rule bypass /api/*, /print/*, /atm/*; no caching of any private or API response.
   Keep production apex Vercel DNS unchanged until test is complete.
   Razorpay Test webhook: https://atm-test.paynprint.shop/api/payment-webhook
   event order.paid, exact test webhook secret. Never use live credentials in test mode.

5. Verify physical printer and Razorpay Test Mode:
   harmless sample file only; PDF (1, 50, 51 pages), Office, PNG, JPG; A4 and accurate quote;
   test successful, failed, wrong amount/signature, repeated delivery, offline paper/printer;
   no unpaid printing, no duplicate page after restart; check actual output manually.
   Static QR test is reusable. WhatsApp QR opens a prefilled chat; customer taps Send.
   Auto-reply is not yet configured; separate Meta Business API setup required.
   Printer completion is Windows spooler evidence, not physical paper sensor.
   Review uncertain paid orders and arrange merchant refunds as needed; no automatic refunds.

6. Go-live gate — DO NOT change until the above passes and merchant verifies checkout:
   Stop server and agent only after unresolved test orders are closed; keep encrypted DB + relay key backup.
   Activate production hostname(s) on same tunnel (paynprint.shop and www.paynprint.shop),
   verify HTTPS; update DNS only after verifying the prior records and ready state.
   Set Firebase authorized domains as above. Razorpay Live dashboard: merchant verification,
   UPI auto capture, webhook https://paynprint.shop/api/payment-webhook, order.paid event,
   independent Live webhook secret. Use actual matching LIVE key ID and secret locally.
   Set PNP_PAYMENT_MODE=live and PNP_LIVE_APPROVED=PHYSICAL_TEST_AND_WEBHOOK_VERIFIED
   only when physical and test webhook are verified.
   Server creates separate live SQLite + encryption key. Recreate production shop and pair
   new station.json. Only then print permanent Web and WhatsApp QR stickers; do not reuse tests.
   Before opening to customers check live status and owner/admin auth; start with a supervised
   real customer checkout, not an automatic test charge. Keep the demo labelled demo.
   If something fails, stop accepting new jobs; reconcile already captured payments first.
   Do not delete data, rotate relay key, or automatically reprint uncertain paid jobs.

7. PC must run continuously with internet, dedicated standard Windows user, BitLocker/encrypted
   disk, restricted local folders, Windows/LibreOffice updates, malware protection and backups.
   PayNPrint state is in %LOCALAPPDATA%\PayNPrint\Server and ATM-SelfHost.
   Only authorized operators can open this folder. Keep backups of DB + relay.key together
   after clean stop; no private customer PDFs in shared storage. Review abandoned/uncertain
   spool files and retention policy. Separate test/live directories must not be mixed.
   Configure Startup (Task Scheduler at operator logon) only after local tests. Do not run
   multiple agents/servers concurrently for the same printer. No guaranteed uptime on a single PC.
   Razorpay transaction fees, internet/electricity and existing domain renewal are not waived.

Public pages: /, /atm-demo, /atm/status, /atm/admin, /atm/shop, /print/<kiosk-id>.
Source release is isolated from the prior Vercel deployment. This package does not connect
to your Cloudflare, Firebase or Razorpay account until you set up those services yourself.
