import {getVercelOidcToken} from '@vercel/oidc';
import {webhookBridge} from '../server/atm-pilot-bridge.mjs';
export async function POST(request){return webhookBridge(request,{getToken:getVercelOidcToken});}
