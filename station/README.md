# PayNPrint print station

[First test in English and Telugu](START-HERE.txt)

A supervised A4 test for an installed Canon MF4150 / MF4100 series Windows driver. Use the sample before trying other test PDFs. The web preview has no printer connection. The desktop process uses the same estimate as the web calculator and can accept test orders from a local tab or a paired test phone. It works independently of the Firebase pilot, cloud orders, payments and automatic dispatch.

## Phone test on a private network

The station starts on loopback with phone access off. Select **Connect phone**, choose the private Wi-Fi interface and acknowledge the sample-only warning. The QR code is generated locally, expires in two minutes and can be claimed once. Scan it with a phone on the same private network.

**Use non-sensitive test pages only.** The local transfer uses unencrypted HTTP. A network observer could access page images or pickup information. This is a supervised test for a trusted network. Keep public access, port forwarding and unattended printing disabled.

- A separate temporary IPv4 listener binds only to the address selected on the PC. It checks the originating subnet, host and origin. Its API exposes pairing, adding one order, checking its status and cancelling it while queued. The operator endpoints stay on loopback.
- The single-use QR claim is in the URL fragment. Pairing removes it from the address bar, rotates it to a different guest token and limits subsequent actions to the same client address. If connectivity is lost, check the PC queue before creating another order.
- The phone renders the PDF into grayscale images and transmits the images and settings after consent. The server checks the length of the decompressed data and receives it outside the printer lock. The original PDF and filename are excluded.
- Phone sessions last up to 30 minutes after pairing and end within 30 seconds after cancellation or pickup. **Stop sharing** closes the guest server. An already queued job stays on the PC.
- Use **Try 3 pages** to load the numbered duplex fixture. Two copies should show six printed sides, four sheets and a ₹12 estimate. **Simulate print** runs the pickup test for ₹0 without using paper.

## Local customer and operator flow

Open the customer screen from the station tab. It receives an expiring, random invitation scoped to a single order. The new tab has no opener and stores its own session key. The operator controls the printer. Keep both tabs on a trusted, supervised PC.

1. Submit the sample for ₹0. The customer tab displays the order number and a six-digit pickup code. A repeated request using that invitation returns the same receipt.
2. Select **Review pages** on the matching row. The customer’s settings are locked, and the server compares the grayscale pages, copies and sides with the queued job. A cancelled or changed job cannot use the old ticket.
3. Select **Simulate print** for a paper-free test. For paper output, explicitly confirm the job in Windows and verify the result on paper. Driver uncertainty puts the order on hold. Inspect the tray and Windows queue before resolving it.
4. Use **Confirm pickup**. A code is accepted only for its own ready or simulated order. Five wrong attempts trigger a one-minute delay. The code is removed after collection or cancellation.

The station holds up to eight active orders with 20 source pages combined. Unused links last 15 minutes. Active orders expire 30 minutes after creation or their latest state transition. The station clears queued raster data on submission, simulation, cancellation and expiry. It retains the final receipt for five minutes so the customer can see the result. A background task removes expired objects every 15 seconds when the station is idle. Restarting ends all sessions. The station cannot cancel jobs already in the Windows spooler.

The browser-only practice screen is at /station/index.html?demo in previews. Run npm run station:offline to build offline/PayNPrint-Pickup-Demo.html for disconnected use. The standalone version bundles PDF.js, its local rendering support and the sample sheet. It uses an in-page PDF worker fallback and disables network connections. Its simulated pickup code is for practice only.

## Build on Windows 11 x64

Use Node.js 24.x and Go 1.24 or later. The pilot was built with Go 1.27.5. In PowerShell, from the repository root, run the following.

~~~powershell
npm.cmd ci
npm.cmd run verify
npm.cmd run station:prepare
Set-Location station
go test ./...
go vet ./...
$env:CGO_ENABLED = "0"
$env:GOARCH = "amd64"
go build -trimpath -buildvcs=false -ldflags="-s -w" -o PayNPrint-Station.exe .
Get-FileHash .\PayNPrint-Station.exe -Algorithm SHA256
~~~

For a cross-build, set GOOS to windows for the build and Windows vet step only. To run the browser preview, run npm run station:preview at the repository root and open /station/index.html on the printed local address. Vercel preview builds also include this path. Production builds omit the station.

## Local operation

- A random loopback port and a per-start key restrict access to this browser session. The URL fragment is removed after launch. Keep the console address private. This pilot assumes a trusted Windows account and browser.
- PDF.js renders the PDF in the browser. The local process receives fixed-size grayscale pages only. At 1600 × 2264 pixels, each source page uses about 3.6 MB before display or driver overhead. Proofread all pages, especially forms and fine text.
- Windows enumerates installed local queues. Pick the correct printer explicitly. The app checks driver, port, reported status, pending jobs and duplex capability. Driver status can be stale. Confirm the physical device and the paper yourself.
- A one-use ticket binds the page pixels and settings for five minutes. It is consumed before Windows confirmation. A second status check follows approval. The job uses a private per-job DEVMODE, a generic spool title and Windows GDI. No driver defaults are saved.
- The station collates copies and inserts a blank back between odd-length duplex copies. Disable blank-page suppression and multi-page layout in the printer preferences. The driver may override settings. Confirm physical output.
- The server does not intentionally write PDFs, raster pages or session secrets to disk. Windows, the browser, spooler and printer have their own retention policies. Clear each job and close the station after use. The optional local JSON report contains counts, status, time and any returned job number.

## Acceptance checks

1. Start with the built-in sample and no printer selected. Check the estimate without spending paper.
2. Select the correct Canon queue. Check the job and cancel at the Windows dialog. Confirm the queue remains empty.
3. Check again and approve one test sheet. Verify borders, grayscale, small text and orientation. Record the result.
4. If duplex is supported, test two copies of a three-page numbered PDF. Verify four sheets with each copy beginning on its own front.
5. Review any missing output in the Windows queue before starting a new job. The software does not poll for physical completion or resume interrupted jobs.

Go tests use a simulated queue. Hardware acceptance on Windows 11 with the actual Canon is still pending. Do not use this unsigned pilot as an unattended public kiosk.
