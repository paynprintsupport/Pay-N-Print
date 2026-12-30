import {getVercelOidcToken} from '@vercel/oidc';
import {agentBridge} from '../server/atm-pilot-bridge.mjs';
export async function GET(request){return agentBridge(request,{getToken:getVercelOidcToken});}
export async function POST(request){return agentBridge(request,{getToken:getVercelOidcToken});}
