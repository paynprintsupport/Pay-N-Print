import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {PDFDocument, PDFName} from 'pdf-lib';
import {parseRange, sequence, printFile} from '../station/ui/print-file.mjs';

test('ranges preserve order, support Telugu numerals, and accept the last page', () => {
  assert.deepEqual(parseRange('1000, 3 – 4, ౧', 1000, 2), [1000, 3, 4, 1]);
  assert.deepEqual(parseRange(' ', 3, 3), [1, 2, 3]);
  assert.deepEqual(parseRange('1-5', 38, 2), [1, 2, 3, 4, 5]);
});
test('ranges reject invalid, repeated or excessive pages before allocating images', () => {
  for (const text of ['1-4,3','0','2,','6-4','1e1','-3','4.0','2 3','31','4--5','a','0-2','2,2','1'.repeat(105)])
    assert.throws(() => parseRange(text, 30, 1));
  for (const args of [['',11,1],['2-7',20,2],['3,7,9,10',10,3],['1',1001,1],['1',1,4],['1',1,0]])
    assert.throws(() => parseRange(...args));
});
test('each duplex set starts on a new sheet and only internal padding is included', () => {
  assert.deepEqual(sequence(3,2,true),[0,1,2,null,0,1,2]);
  assert.deepEqual(sequence(1,3,true),[0,null,0,null,0]);
  assert.deepEqual(sequence(2,2,true),[0,1,0,1]);
  assert.deepEqual(sequence(3,2,false),[0,1,2,0,1,2]);
  assert.throws(() => sequence(4,3,true));
});
test('A4 PDF reuses precise grayscale images, includes blank backs and no original text', async () => {
  const size = 1600 * 2264;
  const pixels = new Uint8Array(size * 3);
  pixels.fill(127, size, size * 2);
  pixels.fill(255, size * 2);
  const pdf = await printFile({pages:3, copies:2, duplex:true, pixels});
  const data = await pdf.arrayBuffer();
  const doc = await PDFDocument.load(data,{updateMetadata:false});
  assert.equal(doc.getPageCount(),7);
  assert.equal(String(doc.catalog.lookup(PDFName.of('ViewerPreferences')).get(PDFName.of('Duplex'))),'/DuplexFlipLongEdge');
  assert.equal(doc.getTitle(),undefined);
  const refs = doc.getPages().map((page,i) => {
    assert.deepEqual(page.getSize(),{width:595.28,height:841.89});
    if (i===3) {
      assert.equal(page.node.Contents(),undefined);
      return null;
    }
    const ref=page.node.Resources().lookup(PDFName.of('XObject')).get(PDFName.of('Sheet'));
    const image=doc.context.lookup(ref);
    assert.equal(String(image.dict.get(PDFName.of('ColorSpace'))),'/DeviceGray');
    const idx=i%4;
    assert.equal(Buffer.compare(inflateSync(image.contents),pixels.subarray(idx*size,(idx+1)*size)),0);
    return String(ref);
  });
  assert.deepEqual(refs.slice(0,3),refs.slice(4));
  assert.equal(new Set(refs).size,4);
  await assert.rejects(printFile({pages:2,copies:1,duplex:false,pixels}));
});
