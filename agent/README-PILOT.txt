PayNPrint ATM 2.1.1 - Windows 11 Pilot (not for real customers)
1. Install Python 3.11 or newer, SumatraPDF, and LibreOffice from their official sites.
2. Install the printer's Windows driver; print a Windows test page.
3. Extract this ZIP into a non-shared directory accessible to the dedicated Windows user.
4. Run Setup-Windows.cmd once as administrator to enable printer completion logging.
5. Under the dedicated standard Windows user run Setup-Converter.cmd.
6. When the Preview Firebase connection is ready, sign into the shop dashboard and download
   the pairing configuration (station.json), save it beside station.py, and edit the exact
   printer name, colour capability, and SumatraPDF/LibreOffice paths.
7. Run Start-Agent.cmd under the standard user; verify online and converter-ready in dashboard.
8. Use only non-sensitive sample files, and Razorpay TEST payment only. No real payments yet.
   The preview limits are 10 MB/file, 25 MB/order, 50 pages/file, A4.
Keep station.json private. Do not share customer files or station credentials.
For uncertain print faults, review the printer and order before acknowledgement; do not reprint blindly.
Windows event confirmation is not a physical paper sensor. Paid, expired, or abandoned local PDFs
need manual retention review; do not delete a possibly paid order before resolving it.
