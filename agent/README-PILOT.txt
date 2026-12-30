PayNPrint ATM 2.3.4 - Windows 11 Pilot (not for real customers)

PREPARE
1. Install Python 3.11 or newer, SumatraPDF, and LibreOffice from their official sites.
2. Install the real printer Windows driver; print a Windows test page.
3. Download and extract this ZIP into a private, non-shared folder. Do not run agent as administrator.

CONNECT
4. Open the PayNPrint Preview dashboard, select Mahesh Xerox (or your assigned shop).
5. Download the private Agent Connection File (station.json). Keep it confidential.
   Generating a new connection file replaces the previous credential.
6. Run 1-CONNECT-PRINTER.cmd. Select the downloaded JSON, select the physical printer,
   confirm whether it supports colour, and follow the wizard for software checks.
   If completion logging is disabled, Windows asks for permission to enable it.
7. Run 3-CHECK-PRINTER.cmd. It verifies PDF, PNG, JPG, Office RTF to A4, the Windows queue and authenticated Test gateway. An optional ONE-sheet local test requires typing PRINT. No customer job/payment is created. Confirm paper actually came out.
8. Run 2-START-AGENT.cmd. On the dashboard click Printer Status.
   Online / ready and Converter: Ready must both be displayed.

Pilot: sample files only. Razorpay TEST payment only. No real payments.
10 MB/file, 25 MB/order, 50 pages/file, A4 only. Keep station.json private.
Use a dedicated Windows user and printer queue. No manual confirmation per print.
Windows print-completion logging is not a paper sensor. If a print is uncertain,
investigate rather than reprint blindly. Do not delete possible paid order files.
If a previous ledger exists, resolve the order before pairing or changing the configuration.
If diagnostic-review.json exists, inspect actual paper and the Windows queue. Only after resolving the local test remove that review marker; never delete an unresolved station-ledger.json.
The agent sends machine requests only to https://www.paynprint.shop/api/atm-pilot-agent . The Preview URL in station.json identifies this pilot. No Vercel bypass token is needed or stored.
Original advanced setup commands are included as a fallback.
