"""Pilot A4 normalization on the paired Windows station."""
import subprocess
import fitz
from PIL import Image, ImageOps, ImageSequence
MAX_PAGES=50
IMAGE_EXT={".jpg",".jpeg",".png",".bmp",".tiff",".tif",".webp",".gif"}
OFFICE_EXT={".doc",".docx",".xls",".xlsx",".ppt",".pptx",".odt",".ods",".odp",".rtf",".txt",".csv"}
Image.MAX_IMAGE_PIXELS=35_000_000
def a4_for(rect):
    return fitz.Rect(0,0,842,595) if rect.width>rect.height else fitz.Rect(0,0,595,842)

def normalize(source, target, libreoffice):
    """Return trusted page count; output is a newly assembled A4 PDF, never original input bytes."""
    ext=source.suffix.lower()
    if ext in OFFICE_EXT:
        out=source.parent/"office"; out.mkdir()
        profile=source.parent/"profile"; profile.mkdir()
        # Use a fresh profile with the highest macro security and external link updates disabled.
        user=profile/"user";user.mkdir()
        (user/"registrymodifications.xcu").write_text('<oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item><item oor:path="/org.openoffice.Office.Writer/Update"><prop oor:name="Link" oor:op="fuse"><value>0</value></prop></item></oor:items>',encoding="utf-8")
        result=subprocess.run([str(libreoffice),"-env:UserInstallation="+profile.as_uri(),"--headless",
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

