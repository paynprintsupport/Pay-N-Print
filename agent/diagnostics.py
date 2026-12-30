"""Operator-only Windows diagnostics. Optional one-sheet local test, never a customer job."""
import json
import os
import sys
import tempfile
from pathlib import Path
from uuid import uuid4
import station
from preflight import run_converter_checks,make_print_sample

def optional_print(config,ask=input,printer=station.print_file,marker=station.DIAGNOSTIC_REVIEW):
    if marker.exists() or station.LEDGER.exists():
        print("PRINT REVIEW REQUIRED. Inspect the paper and queue before another test.");return False
    if not station.printer_ready(config["printer"]):
        print("PRINTER NOT READY. No test sheet sent.");return False
    if not Path(config.get("sumatra","")).is_file():
        print("SumatraPDF not found. No test sheet sent.");return False
    if ask("Print ONE A4 local test sheet? Type PRINT to confirm: ").strip()!="PRINT":
        print("No sheet sent.");return False
    try:
        with tempfile.TemporaryDirectory(prefix="pnp-print-test-") as folder:
            path=Path(folder)/("pnp-local-test-"+uuid4().hex+".pdf")
            make_print_sample(path)
            # Write a non-customer marker before dispatch. An uncertain print must not be retried automatically.
            with marker.open("x",encoding="utf-8") as f:json.dump({"kind":"local-test","status":"review-if-interrupted"},f)
            printer(config,{"mode":"bw","copies":1,"pages":1},path)
        marker.unlink()
        print("WINDOWS COMPLETION: PASS. Confirm the physical sheet came out.");return True
    except Exception:
        print("PRINT COMPLETION NOT CONFIRMED. Check paper and queue. Do not run again until reviewed.");return False

def main():
    if os.name!="nt":raise SystemExit("Run on the shop Windows PC.")
    import msvcrt
    with (station.BASE/"station.lock").open("a+b") as lock:
        try:msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:raise SystemExit("Close the running station agent before diagnostics.")
        try:
            config=station.validate_connection(json.loads(station.CONFIG.read_text(encoding="utf-8")))
        except Exception:raise SystemExit("Run 1-CONNECT-PRINTER.cmd first.")
        print("PayNPrint ATM - local preflight. No customer job or payment.")
        checks=run_converter_checks(config)
        for name,ok in checks.items():print("A4 "+name+": "+("PASS" if ok else "NOT READY"))
        ready=station.printer_ready(config["printer"]);print("Windows queue: "+("READY" if ready else "NOT READY"))
        try:
            p=station.send(config,"probe");print("Test gateway: "+("CONNECTED" if p.get("paired") is True and p.get("pilot") is True else "NOT VERIFIED"))
        except Exception:print("Test gateway: NOT VERIFIED (check internet and dashboard pairing).")
        if ready and all(checks.values()):optional_print(config)
        else:print("Fix NOT READY items before any local print test.")
        print("No Razorpay transaction or customer print job was created.")

if __name__=="__main__":main()
