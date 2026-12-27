// Build a self-contained practice screen with no connection to a queue.
import { build } from 'vite';
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import './prepare.mjs';
const base = resolve('station/bundle');
const text = (path) => readFileSync(resolve(base, path), 'utf8');
const encoded = (path) => readFileSync(resolve(base, path)).toString('base64');
const result = await build({
  configFile: false,
  publicDir: false,
  envDir: false,
  mode: 'offline',
  build: {
    write: false,
    target: 'esnext',
    rolldownOptions: { input: resolve(base, 'app.mjs'), output: { format: 'es', codeSplitting: false } },
  },
});
const modules = (Array.isArray(result) ? result[0] : result).output.filter((x) => x.type === 'chunk');
if (modules.length !== 1) throw Error('Expected a single module');
const files = { 'office.js': encoded('office.js'), 'test.pdf': encoded('test.pdf'), 'duplex.pdf': encoded('duplex.pdf') };
const notices = ['fonts-license.txt', 'pdfjs-license.txt', 'qr-license.txt','formats-license.txt'];
for (const dir of ['standard_fonts', 'cmaps', 'iccs', 'wasm']) {
  for (const name of readdirSync(resolve(base, dir))) {
    const path = dir + '/' + name;
    if (name.startsWith('LICENSE')) notices.push(path);
    else if (dir !== 'wasm') files[path] = encoded(path);
  }
}
const runtime = [
  'const offlineAssets=' + JSON.stringify(files) + ';',
  'function decode(path){return Uint8Array.from(atob(offlineAssets[path]),c=>c.charCodeAt(0))}',
  'window.fetch=async input=>{const url=new URL(input.url||input);const path=url.pathname.slice(1);',
  "if(url.origin!=='https://offline.invalid'||!Object.hasOwn(offlineAssets,path))throw Error('Offline only');",
  'return new Response(decode(path),{status:200})};',
].join('\n');
const worker = text('pdf.worker.mjs').replace(/<\/script/gi, '<\\/script');
const csp =
  "default-src 'none'; script-src 'unsafe-inline'; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
let css = text('style.css');
for (const font of ['en', 'te'])
  css = css.replace('./' + font + '.woff2', 'data:font/woff2;base64,' + encoded(font + '.woff2'));
let html = text('index.html')
  .replace('<html lang="en"', '<html data-offline lang="en"')
  .replace('<head>', () => '<head><meta http-equiv="Content-Security-Policy" content="' + csp + '">')
  .replaceAll('./icon.svg', 'data:image/svg+xml;base64,' + encoded('icon.svg'))
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + css + '</style>')
  .replace(/<script type="module" src="\.\/app\.mjs"><\/script>/, '')
  .replace(
    '</body>',
    () =>
      '<script>' +
      runtime +
      '</script>\n<script type="module">' +
      worker +
      '</script>\n<script type="module">' +
      modules[0].code.replace(/<\/script/gi, '<\\/script') +
      '</script>\n<!--\n' +
      notices.map(text).join('\n').replaceAll('--', '–') +
      '\n-->\n</body>',
  );
if (html.includes('src="./app.mjs"') || html.includes('href="./style.css"'))
  throw Error('Missing inline resource');
mkdirSync('offline', { recursive: true });
writeFileSync('offline/PayNPrint-Pickup-Demo.html', html);
