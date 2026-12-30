import { createHmac } from 'node:crypto';
import { equal } from './tokens.mjs';
import { KioskError } from './kiosk-service.mjs';
export function parseWebhook(raw,signature,secret){
  if(!secret)throw new KioskError(503,'Webhook not configured.');
  if(!equal(signature,createHmac('sha256',secret).update(raw).digest('hex')))throw new KioskError(401,'Invalid webhook signature.');
  let payload;try{payload=JSON.parse(raw.toString('utf8'));}catch{throw new KioskError(400,'Invalid JSON.');}
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new KioskError(400,'Invalid webhook payload.');
  if(payload.event!=='order.paid')return null;
  const order=payload.payload?.order?.entity;
  if(!order||!/^order_[A-Za-z0-9]+$/.test(order.id)||!(/^[a-f0-9-]{36}$/.test(order.receipt)))return null;
  return {jobId:order.receipt,gatewayId:order.id};
}
