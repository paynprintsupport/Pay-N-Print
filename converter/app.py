"""Private document normalization service. Public requests require a short-lived, signed upload ticket."""
import base64
import hashlib
import hmac
import json
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.parse import unquote

import fitz
from PIL import Image, ImageOps, ImageSequence
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

KEY = os.environ.get("ATM_CONVERSION_KEY", "")
ORIGIN = os.environ.get("ATM_PUBLIC_ORIGIN", "")
os.umask(0o077)
ROOT = Path(os.environ.get("ATM_DOCUMENT_DIR", "./private-files")).resolve()
LIMIT = 50 * 1024 * 1024
MAX_PAGES = 50
ID = re.compile(r"^[a-f0-9-]{36}$")
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".tiff", ".tif", ".webp", ".gif"}
OFFICE_EXT = {".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".odt", ".ods", ".odp", ".rtf", ".txt", ".csv"}
Image.MAX_IMAGE_PIXELS = 35_000_000

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(CORSMiddleware, allow_origins=[ORIGIN], allow_methods=["POST"], allow_headers=["Authorization", "Content-Type", "X-Filename"])

def b64(b):
    return base64.urlsafe_b64encode(b).decode().rstrip("=")

def sign(data):
    raw = b64(json.dumps(data,separators=(",",":"),ensure_ascii=False).encode())
    return raw + "." + b64(hmac.digest(KEY.encode(), raw.encode(), "sha256"))

def claims(request, kind):
    if len(KEY)<32:
        raise HTTPException(503,"Document processing is unavailable.")
    header = request.headers.get("authorization","")
    try:
        raw, sig = header.removeprefix("Bearer ").split(".")
        if not header.startswith("Bearer ") or len(raw)>=4000: raise ValueError()
        if not hmac.compare_digest(sig,b64(hmac.digest(KEY.encode(),raw.encode(),"sha256"))): raise ValueError()
        p = json.loads(base64.urlsafe_b64decode(raw+"="*(-len(raw)%4)))
        if p["type"]!=kind or p["exp"]<int(time.time()*1000): raise ValueError()
        if not ID.fullmatch(p["fileId"]) or not ID.fullmatch(p["jobId"]): raise ValueError()
        return p
    except (ValueError, KeyError, TypeError, AssertionError):
        raise HTTPException(401,"Invalid or expired ticket.")

def a4_for(rect):
    return fitz.Rect(0,0,842,595) if rect.width>rect.height else fitz.Rect(0,0,595,842)

def normalize(source, target):
    """Return trusted page count; output is a newly assembled A4 PDF, never original input bytes."""
    ext=source.suffix.lower()
    if ext in OFFICE_EXT:
        out=source.parent/"office"; out.mkdir()
        profile=source.parent/"profile"
        result=subprocess.run(["libreoffice","-env:UserInstallation="+profile.as_uri(),"--headless",
          "--convert-to","pdf","--outdir",str(out),str(source)],timeout=90,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        converted=out/(source.stem+".pdf")
        if result.returncode or not converted.exists(): raise ValueError("Office document could not be converted.")
        source=converted;ext=".pdf"
    dst=fitz.open()
    try:
        if ext==".pdf":
            with fitz.open(source) as src:
                if not src.is_pdf or src.needs_pass or not 1<=len(src)<=MAX_PAGES: raise ValueError("PDF must be unlocked and contain 1–50 pages.")
                src.bake(annots=True,widgets=True)
                for page in src:
                    target_page=dst.new_page(width=a4_for(page.rect).width,height=a4_for(page.rect).height)
                    if page.get_contents():
                        target_page.show_pdf_page(target_page.rect,page.parent,page.number,keep_proportion=True)
        elif ext in IMAGE_EXT:
            with Image.open(source) as image:
                if not 1<=getattr(image,"n_frames",1)<=MAX_PAGES: raise ValueError("Image must contain 1–50 frames.")
                for frame in ImageSequence.Iterator(image):
                    rgb=ImageOps.exif_transpose(frame).convert("RGBA")
                    clean=Image.new("RGB",rgb.size,"white");clean.paste(rgb,mask=rgb.getchannel("A"))
                    import io
                    buf=io.BytesIO();clean.save(buf,format="JPEG",quality=92)
                    rect=a4_for(fitz.Rect(0,0,*clean.size))
                    pg=dst.new_page(width=rect.width,height=rect.height);pg.insert_image(pg.rect,stream=buf.getvalue(),keep_proportion=True)
        else:
            raise ValueError("Unsupported file format.")
        if not 1<=len(dst)<=MAX_PAGES: raise ValueError("Each file must contain 1–50 pages.")
        dst.save(target,garbage=4,deflate=True)
        return len(dst)
    finally:
        dst.close()

def paths(p):
    directory=ROOT/p["jobId"]
    return directory, directory/(p["fileId"]+".pdf"), directory/(p["fileId"]+".json")

@app.post("/convert")
async def convert(request: Request):
    p=claims(request,"upload")
    name=Path(unquote(request.headers.get("x-filename",""))).name
    ext=Path(name).suffix.lower()
    if ext not in IMAGE_EXT|OFFICE_EXT|{".pdf"}: raise HTTPException(415,"Unsupported file format.")
    directory,pdf,meta=paths(p);directory.mkdir(parents=True,exist_ok=True)
    if (directory/(p["fileId"]+".deleted")).exists(): raise HTTPException(409,"Upload already completed.")
    # An upload ticket can never overwrite a document already quoted.
    lock=directory/(p["fileId"]+".lock")
    try:
        fd=os.open(lock,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600);os.close(fd)
    except FileExistsError:
        if pdf.exists() and meta.exists():
            data=json.loads(meta.read_text());return {"proof":sign(data),"pages":data["pages"],"name":data["name"]}
        raise HTTPException(409,"This upload is already processing.")
    try:
        if pdf.exists() and meta.exists():
            data=json.loads(meta.read_text());return {"proof":sign(data),"pages":data["pages"],"name":data["name"]}
        with tempfile.TemporaryDirectory(dir=directory) as temp:
            temp=Path(temp); source=temp/("source"+ext); normalized=temp/"normal.pdf"; size=0
            with source.open("wb") as f:
                async for chunk in request.stream():
                    size+=len(chunk)
                    if size>LIMIT: raise HTTPException(413,"File exceeds 50 MB.")
                    f.write(chunk)
            if not size: raise HTTPException(400,"Empty file.")
            import asyncio
            pages=await asyncio.to_thread(normalize,source,normalized)
            if normalized.stat().st_size>LIMIT: raise HTTPException(413,"Converted PDF exceeds 50 MB.")
            with normalized.open("rb") as content: sha=hashlib.file_digest(content,"sha256").hexdigest()
            data={"type":"proof","jobId":p["jobId"],"fileId":p["fileId"],"name":name[:150],"pages":pages,"sha256":sha,"exp":int(time.time()*1000)+60*60000}
            normalized.replace(pdf)
            meta.write_text(json.dumps(data))
            return {"proof":sign(data),"pages":pages,"name":data["name"]}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(422,"File cannot be converted safely, is password-protected, or exceeds 50 pages.")
    finally:
        lock.unlink(missing_ok=True)

@app.get("/pdf/{file_id}")
def download(file_id: str,request: Request):
    p=claims(request,"download")
    _,pdf,meta=paths(p)
    if file_id!=p["fileId"] or not pdf.exists() or not meta.exists() or json.loads(meta.read_text())["sha256"]!=p["sha256"]: raise HTTPException(404,"Print document unavailable.")
    return FileResponse(pdf,media_type="application/pdf",headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"})

@app.delete("/pdf/{file_id}")
def delete(file_id: str,request: Request):
    p=claims(request,"delete")
    _,pdf,meta=paths(p)
    if file_id!=p["fileId"]:raise HTTPException(404)
    if meta.exists() and json.loads(meta.read_text())["sha256"]!=p["sha256"]:raise HTTPException(404)
    pdf.unlink(missing_ok=True);meta.unlink(missing_ok=True)
    (pdf.parent/(p["fileId"]+".deleted")).touch(exist_ok=True)
    return {"deleted":True}
