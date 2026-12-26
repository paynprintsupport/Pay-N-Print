export const releaseLabels = {
  stepOrder: ['Queued', 'క్యూ'],
  stepStart: ['Release', 'ప్రారంభం'],
  stepPickup: ['Pickup', 'డెలివరీ'],
  stepDone: ['Collected', 'అందుకున్నారు'],
  tryRelease: ['Practice customer release', 'కస్టమర్ ప్రింట్ పరీక్ష'],
  approveOne: ['Let customer start this job', 'ఈ పనికి కస్టమర్‌కు అనుమతి ఇవ్వండి'],
  allowNote: [
    'You will approve one job in Windows. The customer can then start it within two minutes. Stay at the station.',
    'విండోస్‌లో ఒక్క పనికి అనుమతి ఇస్తారు. రెండు నిమిషాల్లో కస్టమర్ ప్రింట్ ప్రారంభించవచ్చు. స్టేషన్ దగ్గరే ఉండండి.',
  ],
  q_held: ['Waiting for customer', 'కస్టమర్ కోసం వేచి ఉంది'],
  q_requested: ['Sent to station', 'స్టేషన్‌కు పంపారు'],
  askPaper: ['Print now', 'ఇప్పుడే ప్రింట్ చేయండి'],
  askDemo: ['Release test print', 'టెస్ట్ ప్రింట్ ప్రారంభించండి'],
  confirmPaper: [
    'Start this one print job now? It will use real paper and toner.',
    'ఈ ప్రింట్ ఇప్పుడే ప్రారంభించాలా? నిజమైన కాగితం, టోనర్ వాడుతుంది.',
  ],
  testOnly: ['Practice · No paper', 'పరీక్ష · కాగితం వాడదు'],
  realOutput: ['Physical print · Uses paper', 'నిజమైన ప్రింట్ · కాగితం వాడుతుంది'],
  customerTest: [
    'Your turn. Start the test print before the timer ends.',
    'సమయం ముగిసేలోపు టెస్ట్ ప్రింట్ ప్రారంభించండి.',
  ],
  customerPaper: [
    'The operator approved this job. Check the sheets and copies before you start.',
    'సిబ్బంది ఈ పనికి అనుమతించారు. ప్రారంభించే ముందు కాపీలు, షీట్లు సరిచూడండి.',
  ],
  waitDispatch: [
    'Waiting for the operator’s PC. Do not send another order.',
    'కంప్యూటర్ స్పందన కోసం వేచి ఉండండి. మరో ఆర్డర్ పంపవద్దు.',
  ],
  allowPractice: [
    'Try the two-minute customer release. This practice uses no printer.',
    'కస్టమర్ రెండు నిమిషాల్లో ప్రింట్ ప్రారంభించే విధానాన్ని పరీక్షించండి. ప్రింటర్ వాడదు.',
  ],
  allowPickup: [
    'Use the six digits on this ticket to complete the test.',
    'పరీక్ష పూర్తి చేయడానికి టికెట్‌పై ఆరు అంకెల కోడ్ నమోదు చేయండి.',
  ],
  holdPC: [
    'Keep this tab open at the station. The customer can start this job once.',
    'ఈ ట్యాబ్ తెరిచి ఉంచండి. కస్టమర్ ఈ పనిని ఒక్కసారే ప్రారంభించగలరు.',
  ],
  lostTab: [
    'Only the approving tab can send this job. Withdraw approval here if that tab is closed.',
    'అనుమతించిన ట్యాబ్ నుంచే ఈ పనిని పంపగలరు. అది మూసివేస్తే ఇక్కడ అనుమతి రద్దు చేయండి.',
  ],
  revoke: ['Withdraw approval', 'అనుమతి రద్దు'],
  releaseExpired: [
    'Time ended. The order is back in the queue for fresh approval.',
    'సమయం ముగిసింది. మళ్లీ అనుమతి కోసం ఆర్డర్ క్యూలో ఉంది.',
  ],
  releaseRevoked: [
    'Approval withdrawn. The order is back in the queue.',
    'అనుమతి రద్దయింది. ఆర్డర్ తిరిగి క్యూలో ఉంది.',
  ],
  releaseBlocked: [
    'The station stopped this job before submission. Check the printer and review again.',
    'ప్రింటర్‌కు పంపే ముందు పని ఆగింది. ప్రింటర్ తనిఖీ చేసి మళ్లీ చూడండి.',
  ],
  releaseActive: [
    'Finish or withdraw the current approval before checking another print.',
    'మరో పని ముందు ప్రస్తుత అనుమతిని పూర్తి చేయండి లేదా రద్దు చేయండి.',
  ],
  releaseUnavailable: [
    'This job is unavailable for customer release. Check the order and connection.',
    'ఈ పనికి ఇప్పుడు అనుమతి ఇవ్వలేరు. ఆర్డర్, కనెక్షన్ చూడండి.',
  ],
  releaseUnknown: [
    'Check the order, Windows queue and paper tray before any new attempt.',
    'మళ్లీ ప్రయత్నించే ముందు ఆర్డర్, విండోస్ క్యూ, పేపర్ ట్రే చూడండి.',
  ],
  releasePending: [
    'Review the one-job approval in Windows. Choose No to stop.',
    'విండోస్‌లో ఒక పని అనుమతి చూడండి. ఆపడానికి No నొక్కండి.',
  ],
  dispatching: ['Sending the approved job to Windows…', 'అనుమతించిన పని విండోస్‌కు పంపుతున్నాం…'],
  autoSubmitted: [
    'Windows accepted the job. Inspect the paper before confirming pickup.',
    'విండోస్ పని స్వీకరించింది. డెలివరీ ముందు ప్రింట్ సరిచూడండి.',
  ],
  waitRefresh: ['Checking the release status…', 'ప్రింట్ స్థితి చూస్తున్నాం…'],
};
