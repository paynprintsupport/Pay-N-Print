import { parseRange, printFile, sequence } from './print-file.mjs';

export const pageLabels = {
  selectPages: ['Select pages', 'పేజీలు ఎంచుకోండి'],
  chosenPages: ['Selected pages', 'ఎంచుకున్న పేజీలు'],
  sourceCount: ['Pages in PDF', 'PDFలో పేజీలు'],
  chooseRange: ['Select fewer pages to fit 10 printed sides including copies.', 'కాపీలతో కలిపి 10 పేజీలకు మించకుండా ఎంచుకోండి.'],
  rangeHint: ['Enter pages in print order, e.g. 2, 4-6. Leave blank for all.', 'ప్రింట్ కావాల్సిన క్రమంలో పేజీలు ఇవ్వండి. ఉదా. 2, 4-6. అన్నింటికీ ఖాళీగా ఉంచండి.'],
  rangeApply: ['Preview selection', 'ఎంచుకున్నవి చూడండి'],
  rangeMax: ['Maximum pages per copy', 'ఒక్కో కాపీకి గరిష్ఠ పేజీలు'],
  rangeInvalid: ['Enter valid page numbers or increasing ranges.', 'సరైన పేజీ నంబర్లు లేదా చిన్న సంఖ్య నుంచి పెద్ద సంఖ్య వరకు ఇవ్వండి.'],
  rangeRepeat: ['Use each page number only once.', 'ఒకే పేజీ నంబర్ రెండుసార్లు ఇవ్వకండి.'],
  rangeLong: ['Too many pages for these copies.', 'ఈ కాపీలకు పేజీలు ఎక్కువగా ఉన్నాయి.'],
  openOutput: ['Print or save PDF', 'ప్రింట్ / PDF సేవ్'],
  printSize: ['Printer paper size', 'ప్రింటర్ పేపర్ సైజు'],
  printerHint: ['Choose the same paper and one copy in the print dialog. The preview scales to fit. PDFs and pickup passes use A4. Other than Letter and Legal, estimates use the A4 rate.', 'ప్రింట్ డైలాగ్‌లో ఇదే పేపర్ సైజు, ఒక కాపీ ఎంచుకోండి. PDF, పికప్ పాస్ A4లో ఉంటాయి. Letter, Legal మినహా మిగతా సైజులకు A4 అంచనా ధర చూపిస్తాం.'],
  customSize: ['Custom size', 'ఇతర సైజు'],
  widthMM: ['Width (mm)', 'వెడల్పు (mm)'],
  heightMM: ['Height (mm)', 'ఎత్తు (mm)'],
  printError: ['Check the paper size or download the A4 PDF and choose Fit in your PDF reader.', 'పేపర్ సైజు సరిచూడండి లేదా A4 PDF డౌన్‌లోడ్ చేసి PDF రీడర్‌లో Fit ఎంచుకోండి.'],
  manualPrint: ['Open print dialog', 'ప్రింట్ డైలాగ్ తెరవండి'],
  exportA4: ['Download A4 PDF', 'A4 PDF డౌన్‌లోడ్'],
  exportTitle: ['Print-ready PDF', 'ప్రింట్‌కు సిద్ధమైన PDF'],
  fileNote: ['This PDF preserves the selected print mode. It has no password. Keep it private.', 'ఈ PDFలో మీరు ఎంచుకున్న రంగులే ఉంటాయి. ఈ PDFకు పాస్‌వర్డ్ లేదు. జాగ్రత్తగా భద్రపరచండి.'],
  fileCopies: ['All copies are included. Set the printer to 1 copy.', 'అన్ని కాపీలు ఇందులో ఉన్నాయి. ప్రింటర్‌లో 1 కాపీ ఎంచుకోండి.'],
  fileDuplex: ['Print on both sides and flip on the long edge.', 'రెండు వైపులా ప్రింట్ చేయండి. పొడవాటి అంచున తిప్పేలా ఎంచుకోండి.'],
  fileSimplex: ['Print on one side only.', 'ఒక వైపు మాత్రమే ప్రింట్ చేయండి.'],
  fileBlank: ['Keep blank pages between copies so each copy starts on a new sheet.', 'ప్రతి కాపీ కొత్త షీట్‌పై మొదలయ్యేలా మధ్యలో ఖాళీ పేజీలను అలాగే ఉంచండి.'],
  fileFail: ['Could not prepare the PDF. Try fewer pages in Chrome or Edge.', 'PDF సిద్ధం కాలేదు. Chrome లేదా Edgeలో తక్కువ పేజీలతో ప్రయత్నించండి.'],
  handoffFailed: ['Choose your PDF here to continue.', 'కొనసాగడానికి ఇక్కడ మీ PDF ఎంచుకోండి.'],
};

export function pagePanel({ t, read, load, canUse, phone, browserPrint = true }) {
  const $ = id => document.getElementById(id);
  const range = $('rangeDialog'), save = $('pdfDialog'), entry = $('rangeEntry'), link = $('pdfSave');
  const printButton = $('manualPrint');
  const media = $('media');
  const presets = new Map([
    ['A4',[210,297]],['Letter',[215.9,279.4]],['Legal',[215.9,355.6]],['A3',[297,420]],
    ['A5',[148,210]],['A6',[105,148]],['4x6',[101.6,152.4]],['5x7',[127,177.8]]
  ]);
  media.onchange = () => { $('otherSize').hidden = media.value !== 'custom'; };
  let stack, printStyle;
  function discardSheets() {
    printStyle?.remove();
    printStyle=null;
    if (!stack) return;
    for (const canvas of stack.children) canvas.width = canvas.height = 0;
    stack.remove();
    stack = null;
  }
  window.addEventListener('afterprint', discardSheets);
  printButton.onclick = () => {
    const job = read();
    if (!browserPrint || !save.open || !url || !job.pixels || !canUse()) return;
    if(media.value==='custom' && (!$('mediaWidth').reportValidity() || !$('mediaHeight').reportValidity()))return;
    const [width,height] = presets.get(media.value) || [$('mediaWidth').valueAsNumber,$('mediaHeight').valueAsNumber];
    if (![width,height].every(n=>Number.isFinite(n)&&n>=40&&n<=1200))return;
    $('fileStatus').textContent='';
    discardSheets();
    try {
      // Render only the selected raster pages, including blank duplex backs.
      // The user must still confirm the destination in the browser.
      stack = document.createElement('div');
      stack.id = 'printStack';
      const w = 1600, h = 2264;
      for (const index of sequence(job.pages,job.copies,job.duplex)) {
        const sheet = document.createElement('canvas');
        sheet.width = w;
        sheet.height = h;
        const ctx = sheet.getContext('2d', {alpha:false});
        if (index == null) {
          ctx.fillStyle='white';
          ctx.fillRect(0,0,w,h);
        } else {
          const image = ctx.createImageData(w,h);
          for(let j=0, k=index*w*h; j<image.data.length; j+=4,k++){
            if(job.color){
              image.data[j]=job.pixels[3*k];image.data[j+1]=job.pixels[3*k+1];image.data[j+2]=job.pixels[3*k+2];
            }else image.data[j]=image.data[j+1]=image.data[j+2]=job.pixels[k];
            image.data[j+3]=255;
          }
          ctx.putImageData(image,0,0);
        }
        stack.append(sheet);
      }
      // Only validated numeric dimensions reach this stylesheet.
      printStyle = document.createElement('style');
      printStyle.textContent = '@page{size:'+width+'mm '+height+'mm;margin:0}'+
        '@media print{#printStack canvas{width:'+(width-0.3)+'mm!important;height:'+(height-0.4)+'mm!important;object-fit:contain}}';
      document.head.append(printStyle);
      document.body.append(stack);
      window.print();
    } catch {
      discardSheets();
      $('fileStatus').textContent=t('printError');
    }
  };
  let source = null, showPicker = false, url = null, generation = 0;
  function release() {
    generation++;
    discardSheets();
    printButton.hidden = true;
    $('paperSettings').hidden=true;
    if (url) URL.revokeObjectURL(url);
    url = null;
    link.removeAttribute('href');
    link.hidden = true;
  }
  function edit() {
    if (!source || !canUse()) return;
    $('rangeMeta').textContent = t('sourceCount') + ' · ' + source.total;
    $('rangeCap').textContent = t('rangeMax') + ' · ' + Math.floor(10 / read().copies);
    $('rangeError').textContent = '';
    entry.value = source.value;
    range.showModal();
    entry.select();
  }
  $('selectPages').onclick = edit;
  $('cancelRange').onclick = () => range.close();
  $('rangeForm').onsubmit = e => {
    e.preventDefault();
    if (!source || !canUse()) return;
    const {copies, duplex,color} = read();
    const value = entry.value.trim();
    try {
      const selected=parseRange(value, source.total, copies);
      if(color&&selected.length>6)throw Error('inkLimit');
    } catch (err) {
      $('rangeError').textContent = t(err.message);
      entry.focus();
      return;
    }
    range.close();
    load(source.file, source.fixture, {value, copies, color, duplex, paper:media.value});
  };
  $('pdfClose').onclick = () => save.close();
  save.onclose = release;
  window.addEventListener('pagehide', () => {
    if (save.open) save.close();
    release();
  });
  $('downloadA4').onclick = async () => {
    const job = read();
    if (phone || !job.pages || !canUse() || save.open) return;
    release();
    const current = generation;
    const count = sequence(job.pages, job.copies, job.duplex).length;
    $('fileInfo').textContent = t('sourceCount') + ' · ' + count + '  /  ' + t('sheets') + ' · ' +
      (job.duplex ? Math.ceil(count / 2) : count);
    $('fileSettings').textContent = (job.color?t('inkDialog')+' ':'')+t('fileCopies') + ' ' + t(job.duplex ? 'fileDuplex' : 'fileSimplex');
    $('fileBlank').hidden = count === job.pages * job.copies;
    $('fileStatus').textContent = t('transferWait');
    save.showModal();
    try {
      const pdf = await printFile(job);
      if (generation !== current || !save.open || !canUse() || read().pixels !== job.pixels) return;
      link.href = url = URL.createObjectURL(pdf);
      link.hidden = false;
      printButton.hidden = !browserPrint || typeof window.print !== 'function';
      $('paperSettings').hidden = printButton.hidden;
      $('fileStatus').textContent = '';
      (printButton.hidden ? link : printButton).focus({preventScroll:true});
    } catch {
      if (generation === current) $('fileStatus').textContent = t('fileFail');
    }
  };
  return {
    hasSource(){return !!source;},
    recolor(color){
      if(!source||!canUse())return;
      const {copies,duplex}=read();
      load(source.file,source.fixture,{value:source.value,copies,duplex,color,paper:media.value});
    },
    reset() {
      source = null;
      showPicker = false;
      if (range.open) range.close();
      if (save.open) save.close();
      release();
      entry.value = '';
      $('selection').textContent = '';
    },
    prepare(file, fixture, total, value = '') {
      source = {file, fixture, total, value};
      if (!value && (total * read().copies > 10 || (read().color && total>6))) {
        showPicker = true;
        return null;
      }
      return parseRange(value, total, read().copies);
    },
    update() {
      const {pages} = read();
      const enabled = canUse();
      $('rangeTools').hidden = !source || !enabled;
      $('downloadA4').hidden = phone || !pages || !enabled;
      $('selection').textContent = !source ? '' : source.value
        ? t('chosenPages') + ' · ' + source.value : t('sourceCount') + ' · ' + source.total;
      if (showPicker && enabled) {
        showPicker = false;
        edit();
      }
    },
  };
}
