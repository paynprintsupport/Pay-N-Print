export const passLabels = {
  makePass: ['Create pickup pass', 'పికప్ పాస్ తయారు చేయండి'],
  passTitle: ['Counter pickup pass', 'కౌంటర్ పికప్ పాస్'],
  passSend: [
    'Give the .pnp file to a trusted operator using Station 1.9. Share the long opening code separately. Anyone with both can view the pages.',
    'స్టేషన్ 1.9 వాడే నమ్మకమైన సిబ్బందికి .pnp ఫైల్ ఇవ్వండి. పొడవైన కోడ్ వేరుగా ఇవ్వండి. రెండూ ఉంటే పేజీలు చూడవచ్చు.',
  ],
  passKeep: ['Keep these six digits for collection. Closing this screen clears them.', 'ఈ ఆరు అంకెలు పికప్ కోసం దాచుకోండి. ఈ స్క్రీన్ మూసేస్తే అవి పోతాయి.'],
  passPin: ['Your pickup code', 'మీ పికప్ కోడ్'],
  passSave: ['Save private pass · PNG', 'పికప్ పాస్ సేవ్ · PNG'],
  passWarning: ['No order sent · No payment taken', 'ఆర్డర్ పంపలేదు · చెల్లింపు జరగలేదు'],
  passImport: ['Add to counter queue', 'కౌంటర్ క్యూలో చేర్చండి'],
  passCheck: [
    'Match the reference and check the settings. Confirm the job has not already been printed. Duplicate checks reset when the station restarts.',
    'పాస్ నంబర్, సెట్టింగులు సరిచూడండి. ఇప్పటికే ప్రింట్ కాలేదని నిర్ధారించండి. స్టేషన్ మళ్లీ ప్రారంభిస్తే పాత నంబర్లు ఉండవు.',
  ],
  passAdded: ['Added to the counter queue. Review the pages before printing.', 'కౌంటర్ క్యూలో చేర్చాం. ప్రింట్ చేసే ముందు పేజీలు చూడండి.'],
  passUnpaid: ['Pickup pass · Payment unverified', 'పికప్ పాస్ · చెల్లింపు నిర్ధారణ లేదు'],
  passError: ['Check the queue before retrying. No print was requested.', 'మళ్లీ ప్రయత్నించే ముందు క్యూ చూడండి. ప్రింట్ కోరలేదు.'],
  duplicatePass: ['This pass was already imported. Check the queue or create a new pass.', 'ఈ పాస్ ఇదివరకే వాడారు. క్యూ చూడండి లేదా కొత్త పాస్ తయారు చేయండి.'],
};

// Keep the saved card free of the original document, filename and opening key.
export async function passImage(t, {ref, pin}, plan, price) {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 790;
  const c = canvas.getContext('2d');
  function box(color, x, y, w, h) {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  }
  function line(value, y, size, weight, color = '#102442') {
    c.fillStyle = color;
    c.font = weight + ' ' + size + 'px Jakarta, Telugu, sans-serif';
    c.fillText(value, 64, y, 832);
  }
  box('#ffffff',0,0,960,790);
  box('#123b9e',0,0,960,164);
  line('PayNPrint',78,56,800,'#ffffff');
  line(t('passTitle'),136,32,650,'#e3eeff');
  line(ref,246,48,800);
  line(plan,310,32,600);
  line(price,366,32,600);
  box('#edf4ff',50,410,860,200);
  line(t('passPin'),472,33,650,'#234fa6');
  line(pin.slice(0,3) + ' ' + pin.slice(3),575,94,800,'#123b9e');
  line(t('passWarning'),687,32,700,'#884005');
  line('paynprint.shop',747,29,600,'#5c6f8b');
  return new Promise((resolve,reject) => canvas.toBlob(b => b ? resolve(b) : reject(Error()), 'image/png'));
}
