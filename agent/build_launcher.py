"""Build a single Windows x64 Python launcher with all PayNPrint source modules.
This compatibility package requires Windows Python 3.11+ (py.exe) and the
normal SumatraPDF/LibreOffice printer tools; use the Windows CI for a bundled
Python runtime. The launcher is supplied by pip's vendored distlib.
"""
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import sys
from pip._vendor import distlib

ROOT=Path(__file__).resolve().parent
DEPENDENCIES=("onefile.py","station.py","setup_station.py","diagnostics.py",
              "normalize.py","preflight.py","README-PILOT.txt")
def build(output):
    dist=Path(distlib.__file__).parent
    buf=BytesIO()
    def write(zf,name,content):
        zi=ZipInfo(name,(2026,12,30,0,0,0));zi.compress_type=ZIP_DEFLATED
        zf.writestr(zi,content)
    with ZipFile(buf,"w") as zf:
        write(zf,"__main__.py",b"import sys\nfrom onefile import main\nsys.exit(main())\n")
        for name in DEPENDENCIES:write(zf,name,(ROOT/name).read_bytes())
        write(zf,"LICENSE-distlib.txt",(dist/"LICENSE.txt").read_bytes())
    # distlib's standard PE launcher format is launcher + shebang + zipapp.
    output.write_bytes((dist/"t64.exe").read_bytes()+b"#!py.exe -3\r\n"+buf.getvalue())
if __name__=="__main__":build(Path(sys.argv[1]))
