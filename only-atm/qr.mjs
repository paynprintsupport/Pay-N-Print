import QRCode from 'qrcode-terminal/vendor/QRCode/index.js';
import correction from 'qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel.js';
import { PNG } from 'pngjs';

export function renderQr(url) {
  const code = new QRCode(-1, correction.M);
  code.addData(url);
  code.make();
  const scale = 8;
  const margin = 4;
  const size = (code.getModuleCount() + 2 * margin) * scale;
  const png = new PNG({ width: size, height: size });
  png.data.fill(255);
  for (let row = 0; row < code.getModuleCount(); row++) {
    for (let col = 0; col < code.getModuleCount(); col++) {
      if (!code.isDark(row, col)) continue;
      for (let y = 0; y < scale; y++) {
        let offset = ((scale * (row + margin) + y) * size + scale * (col + margin)) * 4;
        for (let x = 0; x < scale; x++, offset += 4) png.data.fill(0, offset, offset + 3);
      }
    }
  }
  return 'data:image/png;base64,' + PNG.sync.write(png).toString('base64');
}
