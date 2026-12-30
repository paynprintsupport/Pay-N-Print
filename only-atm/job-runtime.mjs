import { createJobs } from './jobs.mjs';
import { jobStore } from './job-store.mjs';
import { razorpay } from './gateway.mjs';
import {paymentMode,paymentConfigured} from './payment-mode.mjs';
import { relayStore } from './relay.mjs';

export function jobRuntime(db) {
  const env=process.env;
  const paymentAllowed=paymentConfigured(env);
  return createJobs({store:jobStore(db),
    gateway:razorpay({mode:paymentMode(env),keyId:paymentAllowed?env.ATM_RAZORPAY_KEY_ID:undefined,keySecret:paymentAllowed?env.ATM_RAZORPAY_KEY_SECRET:undefined}),
    conversionOrigin:env.ATM_CONVERSION_ORIGIN,conversionKey:env.ATM_CONVERSION_KEY,
    relay:env.ATM_FILE_MODE==='relay'?relayStore(db,env.ATM_RELAY_KEY):undefined});
}
