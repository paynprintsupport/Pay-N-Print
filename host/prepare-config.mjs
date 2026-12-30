import {mkdirSync,existsSync,writeFileSync} from 'node:fs';import {join} from 'node:path';
const area=join(process.env.LOCALAPPDATA??process.cwd(),'PayNPrint','Server');mkdirSync(area,{recursive:true,mode:0o700});
const file=join(area,'server.env');
if(!existsSync(file))writeFileSync(file,`# PayNPrint local settings. Keep this file private, never upload it to chat or GitHub.
PNP_PAYMENT_MODE=test
PNP_TEST_ORIGIN=https://atm-test.paynprint.shop
ATM_FIREBASE_PROJECT_ID=
ATM_FIREBASE_API_KEY=
ATM_FIREBASE_AUTH_DOMAIN=
ATM_SUPER_ADMIN_UIDS=
# For test mode use rzp_test_ credentials only; copy from your Razorpay dashboard.
ATM_RAZORPAY_KEY_ID=
ATM_RAZORPAY_KEY_SECRET=
ATM_RAZORPAY_WEBHOOK_SECRET=
# Do not set live until successful real-PC test payments, webhook and physical print tests.
PNP_LIVE_APPROVED=
`,{flag:'wx',mode:0o600});
console.log('Private config:',file);
