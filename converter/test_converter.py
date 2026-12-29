import io
import json
import os
import tempfile
import time
import unittest
import uuid
from pathlib import Path

os.environ["ATM_CONVERSION_KEY"]="test-key-not-for-production-1234567890123"
os.environ["ATM_PUBLIC_ORIGIN"]="https://test.example"
temp=tempfile.TemporaryDirectory()
os.environ["ATM_DOCUMENT_DIR"]=temp.name
import fitz
from PIL import Image
from fastapi.testclient import TestClient
import app

def pdf(pages):
    d=fitz.open()
    for i in range(pages):
        p=d.new_page(width=500,height=700);p.insert_text((20,30),"test")
    return d.tobytes()

class TestConverter(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app.app)
        self.job=str(uuid.uuid4());self.file=str(uuid.uuid4())
    def token(self,kind,**kwargs):
        return app.sign({"type":kind,"jobId":self.job,"fileId":self.file,"exp":int(time.time()*1000)+100000,**kwargs})
    def upload(self,data,name="sample.pdf",ticket=None):
        return self.client.post("/convert",content=data,headers={"Authorization":"Bearer "+(ticket or self.token("upload")),"X-Filename":name})
    def test_limit(self):
        self.assertEqual(self.upload(pdf(51)).status_code,422)
        result=self.upload(pdf(50));self.assertEqual(result.status_code,200);self.assertEqual(result.json()["pages"],50)
    def test_image_and_private_download(self):
        image=Image.new("RGB",(300,200),"blue");buf=io.BytesIO();image.save(buf,format="PNG")
        response=self.upload(buf.getvalue(),"photo.png");self.assertEqual(response.status_code,200)
        meta=json.loads((Path(temp.name)/self.job/(self.file+".json")).read_text())
        url="/pdf/"+self.file
        self.assertEqual(self.client.get(url).status_code,401)
        self.assertEqual(self.client.get(url,headers={"Authorization":"Bearer "+self.token("download",sha256="bad")}).status_code,404)
        result=self.client.get(url,headers={"Authorization":"Bearer "+self.token("download",sha256=meta["sha256"])})
        self.assertEqual(result.status_code,200)
        with fitz.open(stream=result.content,filetype="pdf") as d:
            self.assertEqual(d.page_count,1);self.assertAlmostEqual(d[0].rect.width,842);self.assertAlmostEqual(d[0].rect.height,595)
        duplicate=self.upload(pdf(3));self.assertEqual(duplicate.json()["pages"],1)
        response=self.client.delete(url,headers={"Authorization":"Bearer "+self.token("delete",sha256=meta["sha256"])})
        self.assertEqual(response.status_code,200)
    def test_wrong_ticket_and_format(self):
        self.assertEqual(self.upload(pdf(1),ticket="invalid").status_code,401)
        self.assertEqual(self.upload(b"irrelevant","malware.exe").status_code,415)
        self.assertEqual(self.upload(b"not a pdf").status_code,422)

if __name__=="__main__":unittest.main()
