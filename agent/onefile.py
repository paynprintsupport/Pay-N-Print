"""PayNPrint ATM Windows one-file entry point (test pilot).
Keeps pairing and recovery data outside the temporary PyInstaller or ZIP bundle.
No live payments; the original authenticated station protocol is unchanged.
"""
import argparse
import os
import sys
from pathlib import Path

VERSION = "2.3.5"

def location(executable, local_app_data):
    """Preserve an old station's ledger if the EXE is put in its directory."""
    folder = Path(executable).resolve().parent
    if any((folder/name).exists() for name in
           ("station.json", "station-ledger.json", "diagnostic-review.json", "station.lock", "spool")):
        return folder
    return Path(local_app_data) / "PayNPrint" / "ATM"

def configure_state():
    import station
    import setup_station
    exe = sys.executable if getattr(sys, "frozen", False) else sys.argv[0]
    root = location(exe, os.environ.get("LOCALAPPDATA", str(Path.home() / "AppData" / "Local")))
    root.mkdir(parents=True, exist_ok=True)
    station.BASE = root
    station.CONFIG = root / "station.json"
    station.LEDGER = root / "station-ledger.json"
    station.SPOOL = root / "spool"
    station.DIAGNOSTIC_REVIEW = root / "diagnostic-review.json"
    setup_station.BASE = root
    # In a frozen build the dependencies are already bundled; do not accidentally
    # invoke the agent itself with "-m pip" if its compiled converter is broken.
    if getattr(sys, "frozen", False):
        def require_embedded_converter():
            from PIL import Image
            import fitz
            if not Image or not fitz:
                raise RuntimeError("Bundled converter unavailable. Reinstall the agent.")
        setup_station.ensure_converter = require_embedded_converter
    return station, setup_station

def self_test():
    from preflight import run_converter_checks
    checks = run_converter_checks({}, include_office=False)
    for kind, ok in checks.items():
        print(f"A4 {kind}: {'PASS' if ok else 'FAIL'}")
    print("No network, printer, or payment was used.")
    return 0 if checks and all(checks.values()) else 1

def setup(station, wizard):
    print("\nIf upgrading, close the old PayNPrint agent and resolve any existing paid job first.")
    print("Pairing will not create a payment or print a sheet.")
    wizard.main()
    print("Configuration saved. Return to the menu to run diagnostics or start the agent.")

def diagnose():
    import diagnostics
    diagnostics.main()

def start(station):
    if not station.CONFIG.is_file():
        raise RuntimeError("Connect printer first (menu option 1).")
    print("Automatic TEST pilot. Keep this window open. Ctrl+C stops the agent.")
    station.main()

def menu(station, wizard):
    while True:
        print("\n" + "=" * 54)
        print(f"  PAYNPRINT ATM | WINDOWS AGENT {VERSION}")
        print("  TEST PAYMENT PILOT — NOT FOR LIVE CUSTOMERS")
        print("=" * 54)
        print("  1. Connect / pair printer")
        print("  2. Check printer and optional local test")
        print("  3. Start automatic print agent")
        print("  4. Converter self-test (PDF, PNG, JPG)")
        print("  0. Exit")
        print("\n  Station data: " + str(station.BASE))
        print("  Connection: " + ("CONFIGURED" if station.CONFIG.is_file() else "NOT PAIRED"))
        try:
            selection = input("\nSelect option: ").strip()
            if selection == "0": return 0
            if selection == "1": setup(station, wizard)
            elif selection == "2": diagnose()
            elif selection == "3": start(station)
            elif selection == "4": self_test()
            else: print("Choose 0, 1, 2, 3 or 4.")
        except (EOFError, KeyboardInterrupt):
            print("\nStopped."); return 0
        except SystemExit as exc:
            print(str(exc) if isinstance(exc.code, str) else "Operation stopped.")
        except Exception:
            # Avoid echoing private station JSON, credentials, customer filenames,
            # subprocess output, or other potentially sensitive input.
            print("Operation could not complete. Check pairing, printer, dependencies and review status.")

def main(argv=None):
    parser = argparse.ArgumentParser(description="PayNPrint ATM Windows agent (test pilot)")
    parser.add_argument("--version", action="version", version=VERSION)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument("--self-test", action="store_true")
    modes.add_argument("--setup", action="store_true")
    modes.add_argument("--diagnostics", action="store_true")
    modes.add_argument("--start", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if os.name != "nt":
        print("Run PayNPrint ATM on a Windows 11 shop PC."); return 1
    if sys.version_info < (3,11):
        print("Python 3.11 or later is required."); return 1
    station, wizard = configure_state()
    try:
        if args.setup: setup(station, wizard)
        elif args.diagnostics: diagnose()
        elif args.start: start(station)
        else: return menu(station, wizard)
    except KeyboardInterrupt:
        print("Agent stopped."); return 0
    except SystemExit as exc:
        print(str(exc) if isinstance(exc.code, str) else "Operation stopped."); return 1
    except Exception:
        print("Operation could not complete. Check printer, pairing, required software and review status."); return 1
    return 0

if __name__ == "__main__":
    sys.exit(main())
