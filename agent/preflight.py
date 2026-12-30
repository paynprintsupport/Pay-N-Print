"""Harmless local A4 converter self-test. No network, user files or print jobs."""
from pathlib import Path
import tempfile
import uuid

def make_sample_pdf(path, text="PayNPrint ATM - local diagnostic only", size=(340,480)):
    import fitz
    with fitz.open() as doc:
        p=doc.new_page(width=size[0],height=size[1])
        p.insert_text((22,40),text,fontsize=10)
        p.insert_text((22,60),"No customer order or payment.",fontsize=10)
        doc.save(path)

def verified_a4(path, expected=1):
    import fitz
    with fitz.open(path) as doc:
        if not doc.is_pdf or doc.needs_pass or len(doc)!=expected:return False
        return all(abs(min(p.rect.width,p.rect.height)-595)<=2 and abs(max(p.rect.width,p.rect.height)-842)<=2 for p in doc)

def run_converter_checks(config, include_office=True):
    names=["PDF","PNG","JPG"]+(["Office RTF"] if include_office else [])
    checks={k:False for k in names}
    try:
        import normalize
        from PIL import Image
    except Exception:return checks
    try:
        with tempfile.TemporaryDirectory(prefix="pnp-preflight-") as folder:
            root=Path(folder)
            for name in names:
                try:
                    work=root/(name.replace(" ","-"));work.mkdir()
                    ext={"PDF":".pdf","PNG":".png","JPG":".jpg","Office RTF":".rtf"}[name]
                    source=work/("sample"+ext);target=work/"a4.pdf"
                    if name=="PDF":make_sample_pdf(source)
                    elif name in ("PNG","JPG"):
                        with Image.new("RGB",(640,400),"white") as img:img.save(source)
                    else:
                        office=Path(config.get("libreoffice",""))
                        if not office.is_file():continue
                        source.write_text(r"{\rtf1\ansi\deff0{\fonttbl{\f0 Arial;}}\fs24 PayNPrint ATM - Office conversion sample.\par}",encoding="ascii")
                    count=normalize.normalize(source,target,config.get("libreoffice",""))
                    checks[name]=count==1 and verified_a4(target)
                except Exception:checks[name]=False
    except Exception:pass
    return checks

def make_print_sample(path):
    make_sample_pdf(path,"PayNPrint ATM - PRINT TEST ONLY",(595,842))
    if not verified_a4(path):raise RuntimeError("Test page is not A4.")
