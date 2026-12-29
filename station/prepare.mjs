import {buildFormats} from './build-formats.mjs';
import { readFileSync, mkdirSync, cpSync, copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..');
const web = join(root, 'dist', 'demo');
const pdfjs = join(root, 'node_modules/pdfjs-dist');
rmSync(web, { recursive: true, force: true });
mkdirSync(web, { recursive: true });
cpSync(join(here, 'ui'), web, { recursive: true });
await buildFormats(root,web);
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs'])
  cpSync(join(pdfjs, folder), join(web, folder), { recursive: true });
for (const [from, to] of [
  ['pdfjs-dist/legacy/build/pdf.min.mjs', 'pdf.mjs'],
  ['pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'pdf.worker.mjs'],
  ['pdfjs-dist/LICENSE', 'pdfjs-license.txt'],
  ['@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2', 'en.woff2'],
  ['@fontsource-variable/noto-sans-telugu/files/noto-sans-telugu-telugu-wght-normal.woff2', 'te.woff2'],
])
  copyFileSync(join(root, 'node_modules', from), join(web, to));
for (const name of ['icon.svg', 'fonts-license.txt'])
  copyFileSync(join(root, 'public', name), join(web, name));
copyFileSync(join(root, 'src/pricing.mjs'), join(web, 'pricing.mjs'));
const pdf = await PDFDocument.create();
pdf.setTitle('PayNPrint - A4 test sheet');
pdf.setCreationDate(new Date('2026-12-26T00:00:00Z'));
pdf.setModificationDate(new Date('2026-12-26T00:00:00Z'));
const page = pdf.addPage([595.28, 841.89]);
const regular = await pdf.embedFont(StandardFonts.Helvetica),
  bold = await pdf.embedFont(StandardFonts.HelveticaBold);
const line = (x, y, x2, y2, thickness = 1) =>
  page.drawLine({ start: { x, y }, end: { x: x2, y: y2 }, thickness });
const text = (s, y, size = 12, weight = false, x = 47) =>
  page.drawText(s, { x, y, font: weight ? bold : regular, size });
page.drawRectangle({
  x: 24,
  y: 24,
  width: 547,
  height: 794,
  borderWidth: 0.8,
  borderColor: rgb(0, 0, 0),
});
text('PayNPrint', 756, 29, true);
text('A4    /    TEST SHEET    01', 766, 11, true, 408);
line(47, 735, 548, 735, 1.8);
text('Check your print', 667, 30, true);
text('One sheet. One side. No payment.', 640, 14);
text('01     Page edges', 574, 16, true);
text('The thin border should be visible on all four sides.', 551);
text('02     Grayscale', 494, 16, true);
text('The blocks should progress evenly from dark to light.', 471);
for (let i = 0; i < 10; i++) {
  const g = i / 10;
  page.drawRectangle({ x: 47 + i * 50, y: 393, width: 46, height: 52, color: rgb(g, g, g) });
  text(String(100 - i * 10) + '%', 375, 9, false, 53 + i * 50);
}
text('03     Lines and text', 322, 16, true);
for (let i = 0; i < 4; i++) line(47, 294 - i * 11, 547, 294 - i * 11, 0.35 + i * 0.45);
text('0123456789     ABCDEFGHIJKLMNOPQRSTUVWXYZ', 228, 11);
text('Small text should be readable and free of streaks.', 206, 9);
text('04     Colour check', 168, 16, true);
const swatches=[[.92,.12,.2],[.12,.67,.28],[.09,.31,.95],[0,.72,.85],[.82,.1,.64],[.98,.8,.03]];
swatches.forEach(([r,g,b],i)=>{
  page.drawRectangle({x:47+i*84,y:126,width:79,height:27,color:rgb(r,g,b)});
  text(['Red','Green','Blue','Cyan','Magenta','Yellow'][i],110,10,false,50+i*84);
});
line(47, 88, 548, 88);
text('PAYNPRINT    /    SRISAILAM', 62, 10, true);
text('SAMPLE    /    1 OF 1', 62, 10, true, 443);
writeFileSync(join(web, 'test.pdf'), await pdf.save());
// A numbered fixture for testing per-copy sheet boundaries without a personal PDF.
const sample = await PDFDocument.create();
sample.setTitle('PayNPrint - Three-page duplex check');
sample.setCreationDate(new Date('2026-12-26T00:00:00Z'));
sample.setModificationDate(new Date('2026-12-26T00:00:00Z'));
const medium = await sample.embedFont(StandardFonts.Helvetica);
const strong = await sample.embedFont(StandardFonts.HelveticaBold);
for (let i = 1; i <= 3; i++) {
  const p = sample.addPage([595.28, 841.89]);
  const label = (s, x, y, size, bold = false) =>
    p.drawText(s, { x, y, size, font: bold ? strong : medium });
  p.drawRectangle({ x: 28, y: 28, width: 539, height: 786, borderWidth: 1, borderColor: rgb(0, 0, 0) });
  label('PayNPrint', 55, 756, 24, true);
  label('A4     /     DUPLEX TEST', 421, 761, 11, true);
  p.drawLine({ start: { x: 55, y: 730 }, end: { x: 540, y: 730 }, thickness: 1.2 });
  label('0' + i, 55, 535, 148, true);
  label(['Sheet 1, front', 'Sheet 1, back', 'Sheet 2, front'][i - 1], 55, 471, 32, true);
  label(
    [
      'Turn the sheet over along its long edge.',
      'This side should be upright after the turn.',
      'The back of this sheet should be blank.',
    ][i - 1],
    55,
    431,
    15,
  );
  p.drawRectangle({x:55,y:138,width:480,height:13,color:rgb(...swatches[i-1])});
  label('Check each copy', 55, 320, 19, true);
  for (const [index, line] of [
    'Pages 1 and 2 share the first sheet.',
    'Page 3 starts a new sheet.',
    'A second copy starts on a fresh front.',
  ].entries()) {
    const y = 277 - index * 36;
    p.drawRectangle({
      x: 56,
      y: y - 1,
      width: 12,
      height: 12,
      borderWidth: 1,
      borderColor: rgb(0, 0, 0),
    });
    label(line, 83, y, 13);
  }
  p.drawLine({ start: { x: 55, y: 103 }, end: { x: 540, y: 103 }, thickness: 1 });
  label('TWO COPIES    /    FOUR A4 SHEETS', 55, 70, 10, true);
  label('PAGE   ' + i + '   OF   3', 464, 70, 10, true);
}
writeFileSync(join(web, 'duplex.pdf'), await sample.save());

const qr = readFileSync(join(root,'node_modules/qrcode-generator/qrcode.js'),'utf8');
writeFileSync(join(web,'qrcode.mjs'),qr.split('(function (factory) {')[0]+'\nexport default qrcode;\n');
copyFileSync(join(here,'qr-license.txt'),join(web,'qr-license.txt'));

// The mobile checkout needs PDF.js compatibility helpers on older phones.
const atm = join(root, 'dist', 'atm');
mkdirSync(atm, {recursive: true});
for (const name of ['pdf', 'pdf.worker'])
  copyFileSync(join(pdfjs, 'legacy', 'build', name + '.min.mjs'), join(atm, name + '.mjs'));
copyFileSync(join(pdfjs, 'LICENSE'), join(atm, 'pdfjs-license.txt'));
