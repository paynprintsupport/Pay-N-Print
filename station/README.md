# PayNPrint print station

[First test in English and Telugu](START-HERE.txt)

A supervised A4 test for an installed Canon MF4150 / MF4100 series Windows driver. Use the sample before trying other test PDFs. The web preview has no printer connection. The desktop process uses the same estimate as the web calculator and has no order, cloud, payment or automatic dispatch integration.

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
