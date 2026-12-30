"""Windows 11 PayNPrint station. Run only on a dedicated printer queue.
A completed Windows spool event is evidence of delivery to the driver, not a physical paper sensor.
"""
import base64
import hashlib
import tempfile
import re
import json
import os
import subprocess
import sys
import time
import urllib.request
import urllib.error
from urllib.parse import urlencode
from pathlib import Path

BASE=Path(__file__).resolve().parent
CONFIG=BASE/"station.json"
LEDGER=BASE/"station-ledger.json"
SPOOL=BASE/"spool"
NO_WINDOW=0x08000000 if os.name=="nt" else 0
ORIGIN="https://paynprint.shop"
AGENT_ENDPOINT="http://127.0.0.1:8787/api/jobs"
ORIGINS={ORIGIN,"https://atm-test.paynprint.shop"}
ENDPOINTS={AGENT_ENDPOINT,*{origin+"/api/jobs" for origin in ORIGINS}}
DIAGNOSTIC_REVIEW=BASE/"diagnostic-review.json"
OPS={"probe","poll","event","relayRead","relayResult"}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def post_json(url, data):
    # Only the fixed public machine gateway may receive a machine credential.
    if not any(url.startswith(endpoint+"?op=") for endpoint in ENDPOINTS):raise RuntimeError("Unexpected machine endpoint.")
    req=urllib.request.Request(url,data=json.dumps(data).encode(),headers={"Content-Type":"application/json"},method="POST")
    opener=urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(req,timeout=45) as response:
            if response.headers.get_content_type()!="application/json":raise RuntimeError("Gateway response not JSON.")
            raw=response.read(1200001)
            if len(raw)>1200000:raise RuntimeError("Gateway response too large.")
            result=json.loads(raw)
            if not isinstance(result,dict):raise RuntimeError("Invalid gateway response.")
            return result
    except urllib.error.HTTPError as exc:
        raise RuntimeError("Local gateway HTTP "+str(exc.code)) from None

def validate_connection(config):
    if not isinstance(config,dict) or config.get("origin") not in ORIGINS or config.get("agentEndpoint",AGENT_ENDPOINT) not in {AGENT_ENDPOINT,config.get("origin","")+"/api/jobs"}:
        raise RuntimeError("Unexpected PayNPrint pilot connection origin.")
    if not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",str(config.get("kioskId",""))):
        raise RuntimeError("Invalid kiosk ID.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}",str(config.get("machineSecret",""))):
        raise RuntimeError("Invalid machine credential.")
    return config


def powershell(script, env=None):
    p=subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",script],capture_output=True,text=True,timeout=20,
        creationflags=NO_WINDOW,env={**os.environ,**(env or {})})
    if p.returncode: raise RuntimeError("Windows printer status unavailable.")
    return p.stdout.strip()

def printer_ready(printer):
    try:
        # Do not accept new jobs into an already busy or unhealthy queue.
        result=powershell("""
        $ErrorActionPreference='Stop'
        $p=Get-Printer -Name $env:PNP_PRINTER
        $q=@(Get-PrintJob -PrinterName $env:PNP_PRINTER)
        $log=Get-WinEvent -ListLog 'Microsoft-Windows-PrintService/Operational'
        if($p.PrinterStatus -eq 'Normal' -and $q.Count -eq 0 -and $log.IsEnabled){'READY'}else{'NOT_READY'}
        """,{"PNP_PRINTER":printer})
        return result=="READY"
    except Exception:return False

def latest_record():
    value=powershell("""
    $ErrorActionPreference='Stop'
    $log=Get-WinEvent -ListLog 'Microsoft-Windows-PrintService/Operational'
    if(!$log.IsEnabled){throw 'Print completion log disabled'}
    $e=Get-WinEvent -LogName $log.LogName -MaxEvents 1 -ErrorAction SilentlyContinue
    if($e){$e.RecordId}else{0}
    """)
    return int(value)

def print_confirmed(printer, filename, after):
    # Match unique per-file document basename, printer name and event record after submission.
    output=powershell("""
    $events=Get-WinEvent -FilterHashtable @{LogName='Microsoft-Windows-PrintService/Operational';Id=307} -MaxEvents 100 -ErrorAction SilentlyContinue
    foreach($e in $events){
      if($e.RecordId -le [long]$env:PNP_AFTER){continue}
      [xml]$x=$e.ToXml()
      $d=$x.Event.UserData.DocumentPrinted
      if($d -and $d.Param5 -eq $env:PNP_PRINTER -and ([string]$d.Param2).Contains($env:PNP_FILENAME)){
        'CONFIRMED';break
      }
    }
    """,{"PNP_PRINTER":printer,"PNP_FILENAME":filename,"PNP_AFTER":str(after)})
    return "CONFIRMED" in output

def download(f, path):
    req=urllib.request.Request(f["url"],headers={"Authorization":"Bearer "+f["downloadToken"]})
    with urllib.request.urlopen(req,timeout=90) as response,path.open("wb") as output:
        h=hashlib.sha256();size=0
        while True:
            data=response.read(65536)
            if not data:break
            size+=len(data)
            if size>50*1024*1024:raise RuntimeError("Document too large.")
            h.update(data);output.write(data)
    if h.hexdigest()!=f["sha256"]:raise RuntimeError("Document integrity check failed.")

def delete_remote(f):
    req=urllib.request.Request(f["url"],headers={"Authorization":"Bearer "+f["deleteToken"]},method="DELETE")
    with urllib.request.urlopen(req,timeout=20):pass

def save(ledger):
    temp=LEDGER.with_suffix(".tmp")
    with temp.open("w",encoding="utf-8") as f:
        json.dump(ledger,f);f.flush();os.fsync(f.fileno())
    os.replace(temp,LEDGER)

def load():
    if LEDGER.exists():return json.loads(LEDGER.read_text())
    return None

def send(config, op, **data):
    validate_connection(config)
    if op not in OPS or {"kioskId","machineSecret"}.intersection(data):raise RuntimeError("Invalid machine operation.")
    return post_json(config.get("agentEndpoint",AGENT_ENDPOINT)+"?"+urlencode({"op":op}),{"kioskId":config["kioskId"],"machineSecret":config["machineSecret"],**data})

def report(config, ledger):
    return send(config,"event",jobId=ledger["id"],claimId=ledger["claimId"],status=ledger["status"],printedSheets=ledger["printedSheets"],message=ledger.get("message",""))

def print_file(config, file, path):
    printer=config["printer"]
    if not printer_ready(printer):raise RuntimeError("Printer is not ready.")
    after=latest_record()
    settings="paper=A4,fit,simplex,"+("color" if file["mode"]=="colour" else "monochrome")+","+str(file["copies"])+"x"
    result=subprocess.run([config["sumatra"],"-print-to",printer,"-print-settings",settings,"-silent",str(path)],
        timeout=120,creationflags=NO_WINDOW)
    if result.returncode:raise RuntimeError("PDF print command failed.")
    until=time.monotonic()+300
    # Never retry automatically if paper may already have been printed.
    while time.monotonic()<until:
        if print_confirmed(printer,path.stem,after) and printer_ready(printer):return
        time.sleep(2)
    raise RuntimeError("Completion not confirmed by Windows; review required.")

def converter_ready(config):
    try:
        import normalize
        return Path(config.get("libreoffice", "")).is_file()
    except ImportError:return False

def prepare(config, job):
    # The conversion claim contains server-issued UUIDs only; no customer file name used as a path.
    import normalize
    if not re.fullmatch(r"[a-f0-9-]{36}",job["id"]):raise ValueError("Bad job ID")
    paths=[];results=[]
    SPOOL.mkdir(exist_ok=True)
    try:
        for f in job["files"]:
            if not re.fullmatch(r"[a-f0-9-]{36}",f["fileId"]):raise ValueError("Bad file ID")
            ext=Path(f["name"]).suffix.lower()
            if ext not in normalize.IMAGE_EXT|normalize.OFFICE_EXT|{".pdf"}:raise ValueError("Unsupported format")
            path=SPOOL/(job["id"]+"-"+f["fileId"]+".pdf");paths.append(path)
            with tempfile.TemporaryDirectory(dir=SPOOL) as tmp:
                root=Path(tmp);source=root/("source"+ext);target=root/"normal.pdf"
                size=0
                with source.open("wb") as out:
                    for index in range(f["chunks"]):
                        r=send(config,"relayRead",jobId=job["id"],claimId=job["claimId"],fileId=f["fileId"],index=index)
                        data=base64.b64decode(r["data"],validate=True);size+=len(data)
                        if size>f["size"] or size>10*1024*1024:raise ValueError("Upload size mismatch")
                        out.write(data)
                if size!=f["size"]:raise ValueError("Upload size mismatch")
                pages=normalize.normalize(source,target,config["libreoffice"])
                if target.stat().st_size>50*1024*1024:raise ValueError("Converted file too large")
                with target.open("rb") as doc:sha=hashlib.file_digest(doc,"sha256").hexdigest()
                target.replace(path)
                results.append({"fileId":f["fileId"],"pages":pages,"sha256":sha})
    except Exception:
        for path in paths:path.unlink(missing_ok=True)
        send(config,"relayResult",jobId=job["id"],claimId=job["claimId"],error=True)
        return
    # Lost response must not remove a valid locally prepared document after server acceptance.
    result=send(config,"relayResult",jobId=job["id"],claimId=job["claimId"],files=results)
    if result.get("status")=="conversion_failed":
        for path in paths:path.unlink(missing_ok=True)

def process(config, job):
    journal={"id":job["id"],"claimId":job["claimId"],"printedSheets":0,"status":"printing"}
    save(journal)
    try:
        SPOOL.mkdir(exist_ok=True)
        # Download and verify every file before sending the first page.
        paths=[]
        for f in job["files"]:
            path=SPOOL/(job["id"]+"-"+f["fileId"]+".pdf")
            if job.get("transport")=="relay":
                if not path.is_file() or path.stat().st_size>50*1024*1024:raise RuntimeError("Local PDF unavailable.")
                with path.open("rb") as content:
                    if hashlib.file_digest(content,"sha256").hexdigest()!=f["sha256"]:raise RuntimeError("Local PDF integrity failed.")
            else:download(f,path)
            paths.append(path)
        for f,path in zip(job["files"],paths):
            print_file(config,f,path)
            journal["printedSheets"]+=f["pages"]*f["copies"]
            save(journal);report(config,journal)
        journal["status"]="completed";save(journal)
    except Exception:
        journal["status"]="print_review";journal["message"]="Printer or connection requires review; do not reprint automatically.";save(journal)
    # Keep a terminal ledger if acknowledgement is lost. The next poll will safely retry only the report.
    report(config,journal)
    if journal["status"]=="completed":
        if job.get("transport")!="relay":
            for f in job["files"]:
                try:delete_remote(f)
                except Exception:pass
        for path in SPOOL.glob(job["id"]+"-*.pdf"):path.unlink(missing_ok=True)
    LEDGER.unlink(missing_ok=True)

def recover(config, held):
    previous=load()
    if previous and previous["id"]==held["id"] and previous["claimId"]==held["claimId"]:
        journal=previous
        if journal["status"]=="printing":
            journal["status"]="print_review";journal["message"]="Interrupted print; manual review required."
    else:
        journal={**held,"status":"print_review","message":"Claim was interrupted before acknowledgement; manual review required."}
    save(journal);report(config,journal)
    if journal["status"]=="completed":
        for p in SPOOL.glob(journal["id"]+"-*.pdf"):p.unlink(missing_ok=True)
    LEDGER.unlink(missing_ok=True)

def main():
    if os.name!="nt":raise SystemExit("This printer agent requires Windows.")
    import msvcrt
    lock=(BASE/"station.lock").open("a+b")
    try:msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
    except OSError:raise SystemExit("The station is already running.")
    if DIAGNOSTIC_REVIEW.exists():raise SystemExit("Review the local diagnostic print before starting the agent.")
    config=validate_connection(json.loads(CONFIG.read_text(encoding="utf-8")))
    if not config.get("printer") or not Path(config.get("sumatra","")).is_file():
        raise SystemExit("Set printer, SumatraPDF path and HTTPS origin in station.json.")
    from preflight import run_converter_checks
    conversion=False; next_check=0
    while True:
        try:
            if time.monotonic()>=next_check:
                conversion=all(run_converter_checks(config).values())
                next_check=time.monotonic()+(1800 if conversion else 120)
            ready=printer_ready(config["printer"]); conversion=conversion and converter_ready(config)
            if not conversion:next_check=min(next_check,time.monotonic()+120)
            response=send(config,"poll",ready=ready,colour=bool(config.get("colour",False)),relayReady=conversion)
            if response.get("held"):recover(config,response["held"])
            elif response.get("job"):process(config,response["job"])
            elif response.get("prepare"):prepare(config,response["prepare"])
            elif LEDGER.exists():
                # Server already accepted a terminal report; never send the job again.
                old=load()
                if old and old.get("status")=="completed":
                    for p in SPOOL.glob(old["id"]+"-*.pdf"):p.unlink(missing_ok=True)
                LEDGER.unlink(missing_ok=True)
            print("PayNPrint station | Connected | Printer: "+("READY" if ready else "NOT READY")+" | A4 converter: "+("READY" if conversion else "NOT READY"),flush=True)
        except Exception:
            print("PayNPrint station · connection or print review pending",flush=True)
        time.sleep(12)

if __name__=="__main__":main()
