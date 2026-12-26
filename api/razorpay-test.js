import {getFirestore} from 'firebase-admin/firestore';
import {database,gateway} from '../server/services.mjs';
import {receiveEvent} from '../server/payment-events.mjs';

// The standard Request stream preserves the exact signed payload.
export default {
  fetch(request){
    return receiveEvent(request,process.env,settings=>({
      db:getFirestore(database(settings)),
      client:gateway(settings.mode).client
    }));
  }
};
