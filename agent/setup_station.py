"""One-time Windows pilot pairing wizard. Does not send print jobs or payments."""
import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path

BASE=Path(__file__).resolve().parent
ORIGIN="https://pay-n-print-git-only-atm-v2-pay-n-print.vercel.app"
AGENT_ENDPOINT="https://www.paynprint.shop/api/atm-pilot-agent"

def read_pairing(path):
    data=json.loads(Path(path).read_text(encoding="utf-8-sig"))
    if not isinstance(data,dict) or data.get("origin")!=ORIGIN or data.get("agentEndpoint",AGENT_ENDPOINT)!=AGENT_ENDPOINT:
        raise ValueError("Choose a connection file downloaded from the PayNPrint preview dashboard.")
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",str(data.get("kioskId",""))):
        raise ValueError("Invalid kiosk ID.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}",str(data.get("machineSecret",""))):
        raise ValueError("Invalid machine credential.")
    return {k:data[k] for k in ("origin","kioskId","machineSecret")}

def ps(command):
    result=subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",
        "[Console]::OutputEncoding=[Text.UTF8Encoding]::new(); "+command],
        capture_output=True,text=True,encoding="utf-8",timeout=30)
    if result.returncode!=0:
        raise RuntimeError("Windows could not read printer settings.")
    return result.stdout.strip()

def installed_printers():
    raw=ps("$ErrorActionPreference='Stop'; @(Get-Printer | Select-Object -ExpandProperty Name) | ConvertTo-Json -Compress")
    value=json.loads(raw) if raw else []
    if isinstance(value,str): value=[value]
    return sorted(set(x for x in value if isinstance(x,str) and x.strip()))

def choose_number(names, ask=input):
    if not names: raise ValueError("No installed printers. Install the Windows printer driver first.")
    for i,name in enumerate(names,1):
        print(f"  {i}. {name}")
    while True:
        value=ask("Enter printer number: ").strip()
        if value.isdigit() and 1<=int(value)<=len(names): return names[int(value)-1]
        print("Choose a number from the list.")

def locate_exe(relative, roots):
    for root in roots:
        if root:
            exe=Path(root)/relative
            if exe.is_file(): return str(exe)
    return None

def select_file(title,types,initial=None):
    try:
        import tkinter as tk
        from tkinter import filedialog
        root=tk.Tk();root.withdraw()
        try:file=filedialog.askopenfilename(title=title,filetypes=types,initialdir=str(initial or Path.home()))
        finally:root.destroy()
        if file:return Path(file)
        raise ValueError("File selection cancelled.")
    except ImportError:
        candidate=input(title+" (full path): ").strip().strip('"')
        if not candidate:raise ValueError("File selection cancelled.")
        return Path(candidate)

def ensure_program(relative, executable, title):
    roots=[os.environ.get("ProgramFiles"),os.environ.get("ProgramFiles(x86)"),os.environ.get("LOCALAPPDATA"),str(Path.home()/"AppData"/"Local"/"Programs")]
    found=locate_exe(relative,roots)
    if found:return found
    print(title+" was not found in its normal install folder.")
    path=select_file("Select "+executable,[("Executable","*.exe")])
    if not path.is_file() or path.name.lower()!=executable.lower():raise ValueError("Select the correct "+executable+".")
    return str(path)

def check_agent_stopped():
    if (BASE/"station-ledger.json").exists():
        raise RuntimeError("A previous print needs review. Resolve it before changing this station.")
    lock_path=BASE/"station.lock"
    if lock_path.exists():
        import msvcrt
        with lock_path.open("a+b") as lock:
            try:
                msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
                msvcrt.locking(lock.fileno(),msvcrt.LK_UNLCK,1)
            except OSError as exc:
                raise RuntimeError("Close the existing PayNPrint agent before running setup.") from exc

def setup_logging():
    state=ps("if((Get-WinEvent -ListLog 'Microsoft-Windows-PrintService/Operational').IsEnabled){'ENABLED'}else{'DISABLED'}")
    if state=="ENABLED":return
    print("Windows will request administrator permission to enable print completion logging.")
    print("No test document will be printed.")
    if input("Enable logging now? [Y/n]: ").strip().lower() not in ("","y","yes"):
        raise ValueError("Printing cannot start until Event logging is enabled.")
    # Narrow elevated operation only; the station continues as the standard Windows user.
    result=subprocess.run(["powershell.exe","-NoProfile","-Command",
        "$p=Start-Process -FilePath 'wevtutil.exe' -ArgumentList 'sl Microsoft-Windows-PrintService/Operational /e:true' -Verb RunAs -Wait -PassThru; exit $p.ExitCode"],timeout=120)
    if result.returncode or ps("if((Get-WinEvent -ListLog 'Microsoft-Windows-PrintService/Operational').IsEnabled){'ENABLED'}")!="ENABLED":
        raise RuntimeError("Print logging could not be enabled. Enable the PrintService Operational log as administrator.")

def ensure_converter():
    if importlib.util.find_spec("fitz") and importlib.util.find_spec("PIL"):return
    print("The local A4 converter needs PyMuPDF and Pillow.")
    if input("Install the two Python libraries now? [Y/n]: ").strip().lower() not in ("","y","yes"):
        raise ValueError("Converter dependencies are required.")
    subprocess.run([sys.executable,"-m","pip","install","--user","PyMuPDF==1.26.5","Pillow==12.0.0"],check=True)

def main():
    if os.name!="nt":raise RuntimeError("Run this wizard on the shop Windows PC.")
    if sys.version_info<(3,11):raise RuntimeError("Python 3.11 or newer is required.")
    check_agent_stopped()
    print("\nPayNPrint ATM — Connect printer (Pilot)\n")
    print("Download the private connection file from Mahesh Xerox's dashboard.")
    print("Select that file in the window that opens.")
    source=select_file("Select PayNPrint connection file", [("Connection JSON","*.json")],Path.home()/"Downloads")
    config=read_pairing(source)
    config["agentEndpoint"]=AGENT_ENDPOINT
    print("\nInstalled Windows printers:")
    config["printer"]=choose_number(installed_printers())
    print("Selected printer:",config["printer"])
    config["colour"]=input("Does this printer physically support colour? [y/N]: ").strip().lower() in ("y","yes")
    config["sumatra"]=ensure_program("SumatraPDF/SumatraPDF.exe","SumatraPDF.exe","SumatraPDF")
    config["libreoffice"]=ensure_program("LibreOffice/program/soffice.exe","soffice.exe","LibreOffice")
    setup_logging()
    ensure_converter()
    from preflight import run_converter_checks
    checks=run_converter_checks(config)
    for name,ready in checks.items():print("A4 "+name+": "+("PASS" if ready else "NOT READY"))
    if not all(checks.values()):raise RuntimeError("A4 sample conversion failed. Check LibreOffice and Python libraries.")
    try:
        from station import send
        if send(config,"probe").get("paired") is not True:raise RuntimeError("Connection not verified.")
        print("Test gateway: CONNECTED; machine pairing verified.")
    except Exception:print("Test gateway: NOT VERIFIED. Configuration can be saved for offline diagnostics; no customer print is enabled.")
    dest=BASE/"station.json"
    if dest.exists() and source.resolve()!=dest.resolve():
        if input("Replace the local station configuration? [y/N]: ").strip().lower() not in ("y","yes"):
            raise ValueError("Existing configuration unchanged.")
    tmp=dest.with_suffix(".tmp")
    try:
        tmp.write_text(json.dumps(config,ensure_ascii=False,indent=2),encoding="utf-8")
        os.replace(tmp,dest)
    finally:tmp.unlink(missing_ok=True)
    print("\nSETUP COMPLETE. Run diagnostics, then start the automatic agent and check Printer Status on the dashboard.")
    print("Keep this folder and station.json private. Use only harmless sample files and test payment.")

if __name__=="__main__":
    try:main()
    except (Exception, KeyboardInterrupt) as exc:
        # Never print exception contents from JSON, subprocess, or file operations that could contain secrets.
        if isinstance(exc, (ValueError, RuntimeError)): print("Setup stopped:",str(exc) if not isinstance(exc,json.JSONDecodeError) else "Invalid JSON file.")
        else: print("Setup stopped. Check required software, permissions and selected files.")
        sys.exit(1)
