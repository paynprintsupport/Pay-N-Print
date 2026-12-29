import { createHandler } from '../only-atm/http.mjs';
import { clientConfig, runtime } from '../only-atm/runtime.mjs';
export default createHandler({ clientConfig, runtime });
