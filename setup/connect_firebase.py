"""PayNPrint preview connection helper. Run locally, never upload a private key to chat.
Only the fixed Vercel preview project/branch can receive the selected credential.
"""
import json
import os
import shutil
import subprocess
import tempfile
import webbrowser
from pathlib import Path

PROJECT = "pay-n-print"
SERVICE_ACCOUNT = "paynprint-preview-backend@pay-n-print.iam.gserviceaccount.com"
VERCEL_PROJECT = "prj_5NRjhSSqma38SE3xsSsKNMSv5w7S"
VERCEL_ORG = "team_v4VQAOzxCwGsdID6xz3KBcvi"
VERCEL_SCOPE = "pay-n-print"
BRANCH = "only-atm-v2"
VAR = "ATM_FIREBASE_SERVICE_ACCOUNT"
IAM = "https://console.cloud.google.com/iam-admin/serviceaccounts?project=pay-n-print"
ENV_PAGE = "https://vercel.com/pay-n-print/pay-n-print/settings/environment-variables"
STATUS_PAGE = "https://pay-n-print-git-only-atm-v2-pay-n-print.vercel.app/atm/status"

def checked_json(path):
    """Return canonical credential JSON only when it is the precise expected service account."""
    try:
        if not path.is_file() or path.stat().st_size>65536: return None
        data=json.loads(path.read_text(encoding="utf-8-sig"))
        if not isinstance(data,dict): return None
        if (data.get("type")!="service_account" or data.get("project_id")!=PROJECT
                or data.get("client_email")!=SERVICE_ACCOUNT): return None
        key=data.get("private_key","")
        if not isinstance(key,str) or not key.startswith("-----BEGIN PRIVATE KEY-----") or "-----END PRIVATE KEY-----" not in key:
            return None
        # Reject attacker-controlled endpoints; the official key must use Google OAuth.
        if data.get("token_uri")!="https://oauth2.googleapis.com/token": return None
        return json.dumps(data,separators=(",",":"),ensure_ascii=True)
    except (OSError,ValueError,TypeError):
        return None

def find_candidates(downloads):
    try:
        files=[p for p in downloads.glob("*.json") if p.is_file()]
        files.sort(key=lambda p:p.stat().st_mtime,reverse=True)
    except OSError:
        return []
    # Inspect local download folder only. Never transmit non-matching files or their names/data.
    return [p for p in files[:150] if checked_json(p) is not None]

def cli_command(prefix, *args):
    return prefix+list(args)

def invoke(args, *, cwd=None, env=None, key=None, interactive=False):
    # On Windows CLI wrappers use .cmd; all command arguments are fixed by this helper.
    cmd=subprocess.list2cmdline(args) if os.name=="nt" and args[0].lower().endswith((".cmd",".bat")) else args
    shell=isinstance(cmd,str)
    if interactive:
        return subprocess.run(cmd,cwd=cwd,env=env,shell=shell,check=False).returncode==0
    # Never print command output or key. Credential travels to official CLI over stdin ONLY.
    proc=subprocess.run(cmd,cwd=cwd,env=env,shell=shell,input=key,text=True,
                        stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=False)
    return proc.returncode==0

def update_cli(canonical, prefix):
    env=dict(os.environ,VERCEL_ORG_ID=VERCEL_ORG,VERCEL_PROJECT_ID=VERCEL_PROJECT,
             VERCEL_TELEMETRY_DISABLED="1")
    # Do not inherit any unrelated token or project override from another session.
    env.pop("VERCEL_TOKEN",None)
    common=["--scope",VERCEL_SCOPE]
    with tempfile.TemporaryDirectory(prefix="paynprint-preview-") as tmp:
        print("Checking official Vercel CLI login. If login opens, sign in with the PayNPrint Vercel account.")
        if not invoke(cli_command(prefix,"whoami",*common),cwd=tmp,env=env):
            if not invoke(cli_command(prefix,"login"),cwd=tmp,env=env,interactive=True):return False
        print("Saving only the existing Preview branch Secret. Please wait...")
        return invoke(cli_command(prefix,"env","update",VAR,"--environment","preview",
            "--git-branch",BRANCH,"--type","secret","--yes","--project",VERCEL_PROJECT,*common),
            cwd=tmp,env=env,key=canonical)

def choose_key(root, downloads):
    import tkinter as tk
    from tkinter import filedialog, messagebox
    found=find_candidates(downloads)
    if found:
        p=found[0]
        if messagebox.askyesno("PayNPrint","Downloadsలో సరైన PayNPrint Preview JSON దొరికింది. దీన్ని ఉపయోగించాలా?\n\nCorrect key found. Use it?",parent=root):
            return p
    while True:
        name=filedialog.askopenfilename(parent=root,title="Select the downloaded PayNPrint Service Account JSON",initialdir=str(downloads),filetypes=[("Google service account JSON","*.json"),("All files","*.*")])
        if not name:
            if messagebox.askyesno("Correct key needed","సరైన JSON దొరకలేదు. Google Cloud తెరిచి డౌన్‌లోడ్ చేయాలా?\n\nOpen the correct Google Cloud project?",parent=root):
                webbrowser.open(IAM)
                print("Google Cloud: select paynprint-preview-backend, Keys > Add Key > Create new key > JSON.")
                messagebox.showinfo("PayNPrint","paynprint-preview-backend → Keys → Add key → Create new key → JSON.\nడౌన్‌లోడ్ అయిన తర్వాత OK నొక్కి ఆ ఫైల్ ఎంచుకోండి.",parent=root)
                continue
            return None
        p=Path(name)
        if checked_json(p) is not None:return p
        messagebox.showerror("Wrong key","ఈ JSON మన PayNPrint Previewకు సంబంధించినది కాదు. Vercelకు పంపలేదు.\nసరైన paynprint-preview-backend JSON ఎంచుకోండి.",parent=root)

def clipboard_fallback(root,canonical):
    from tkinter import messagebox
    if not messagebox.askyesno("Vercel web setup","The CLI was unavailable or could not save. Copy the verified JSON to your Windows clipboard and open official Vercel settings instead? Only paste it into ATM_FIREBASE_SERVICE_ACCOUNT on Vercel.",parent=root):
        return
    root.clipboard_clear();root.clipboard_append(canonical);root.update()
    webbrowser.open(ENV_PAGE)
    print("Open ATM_FIREBASE_SERVICE_ACCOUNT > Edit > Value, Ctrl+A and Ctrl+V > Save.")
    print("Keep ONLY Preview, branch only-atm-v2. Do not paste in chat.")
    messagebox.showinfo("Vercel","Paste the copied JSON into ATM_FIREBASE_SERVICE_ACCOUNT in Vercel; Preview only, only-atm-v2. Save it, then click OK here to clear clipboard.",parent=root)
    root.clipboard_clear();root.update()
    print("Clipboard cleared. Tell ChatGPT DONE only after saving successfully.")

def main():
    if os.name!="nt":
        print("This helper is intended for Windows 11.");return
    import tkinter as tk
    from tkinter import messagebox
    root=tk.Tk();root.withdraw();root.attributes("-topmost",True)
    try:
        downloads=Path.home()/"Downloads"
        print("PayNPrint Only ATM — secure preview setup")
        print("Project: pay-n-print / Preview / only-atm-v2. No production changes.")
        path=choose_key(root,downloads)
        if not path:return
        canonical=checked_json(path)
        if not canonical:
            messagebox.showerror("PayNPrint","The selected file changed. Re-run setup.");return
        prefix=None
        npx=shutil.which("npx.cmd")
        vercel=shutil.which("vercel.cmd") or shutil.which("vercel.exe")
        if npx:prefix=[npx,"--yes","vercel@latest"]
        elif vercel:prefix=[vercel]
        if prefix and messagebox.askyesno("PayNPrint","సరైన కీని Vercel Previewలో మాత్రమే సురక్షితంగా సేవ్ చేయాలా?\nVercel Login అడిగితే మీ ఖాతాతో లాగిన్ అవ్వండి.\nProduction settings will not change.",parent=root):
            try:
                if update_cli(canonical,prefix):
                    print("DONE — Secret updated for Preview only-atm-v2. No key shown.")
                    messagebox.showinfo("PayNPrint","సురక్షితంగా సేవ్ అయింది. ChatGPTలో DONE అని మాత్రమే చెప్పండి.\nKeep JSON private.",parent=root)
                    return
            except (OSError,subprocess.SubprocessError):
                pass
            print("Automatic CLI save could not be verified. No success claimed.")
        elif not prefix:
            messagebox.showinfo("Vercel CLI unavailable","Node.js or Vercel CLI is not installed. The simpler verified-copy option is available. To enable automatic CLI upload, install Node.js from https://nodejs.org/en/download and run this helper again.",parent=root)
        clipboard_fallback(root,canonical)
    finally:
        root.destroy()

if __name__=="__main__":
    try:main()
    except Exception:
        print("Setup could not finish. No credential details displayed. Please report only this error.")
