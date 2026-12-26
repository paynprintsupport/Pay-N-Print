import { mkdirSync, cpSync, copyFileSync, rmSync, writeFileSync } from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
if (process.argv.includes('--postbuild') && process.env.VERCEL_ENV !== 'preview') process.exit(0);
const here = fileURLToPath(new URL('.', import.meta.url));
const root = resolve(here, '..');
const web = join(here, 'bundle');
const pdfjs = join(root, 'node_modules/pdfjs-dist');
rmSync(web, { recursive: true, force: true });
mkdirSync(web, { recursive: true });
cpSync(join(here, 'ui'), web, { recursive: true });
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs'])
  cpSync(join(pdfjs, folder), join(web, folder), { recursive: true });
for (const [from, to] of [
  ['pdfjs-dist/build/pdf.min.mjs', 'pdf.mjs'],
  ['pdfjs-dist/build/pdf.worker.min.mjs', 'pdf.worker.mjs'],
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
text('04     Paper output', 149, 16, true);
text('After checking the sheet, confirm the result in the print station.', 126);
line(47, 88, 548, 88);
text('PAYNPRINT    /    SRISAILAM', 62, 10, true);
text('SAMPLE    /    1 OF 1', 62, 10, true, 443);
writeFileSync(join(web, 'test.pdf'), await pdf.save());
if (process.env.VERCEL_ENV === 'preview' || process.argv.includes('--preview'))
  cpSync(web, join(root, 'dist/station'), { recursive: true });
