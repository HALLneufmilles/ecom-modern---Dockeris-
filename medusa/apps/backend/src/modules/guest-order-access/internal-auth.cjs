'use strict';
// Prepared service-to-service protocol. Secret and replay store are injected;
// this module neither configures secrets nor registers routes.
const {createHash,createHmac,randomBytes,timingSafeEqual}=require('node:crypto');
const WINDOW_MS=60_000;
function secretKey(secret){
 if(typeof secret!=='string'||Buffer.byteLength(secret)<32)throw Error('INTERNAL_AUTH_CONFIGURATION_INVALID');
 return secret;
}
function input(method,path,timestamp,nonce,body){
 if(typeof method!=='string'||!/^(POST|GET)$/.test(method)||typeof path!=='string'||!/^\/internal\/guest\/[A-Za-z0-9_/-]+$/.test(path)||
   !/^\d{13}$/.test(timestamp)||!/^[a-f0-9]{64}$/.test(nonce)||!Buffer.isBuffer(body)||body.length>16384)throw Error('INTERNAL_AUTH_INVALID');
 return JSON.stringify(['guest-internal-v1',method,path,timestamp,nonce,body.toString('base64')]);
}
function signature(secret,method,path,timestamp,nonce,body){return createHmac('sha256',secretKey(secret)).update(input(method,path,timestamp,nonce,body)).digest('hex');}
function sign({secret,method,path,body,now=Date.now(),nonce=randomBytes(32).toString('hex')}){
 const timestamp=String(now);
 return {'x-guest-internal-time':timestamp,'x-guest-internal-nonce':nonce,'x-guest-internal-signature':signature(secret,method,path,timestamp,nonce,body)};
}
async function verify({secret,method,path,body,headers,replayStore,now=Date.now()}){
 try {
  const timestamp=headers['x-guest-internal-time'],nonce=headers['x-guest-internal-nonce'],supplied=headers['x-guest-internal-signature'];
  if(typeof supplied!=='string'||!/^[a-f0-9]{64}$/.test(supplied)||Math.abs(now-Number(timestamp))>WINDOW_MS)return false;
  const expected=signature(secret,method,path,timestamp,nonce,body);
  if(!timingSafeEqual(Buffer.from(expected,'hex'),Buffer.from(supplied,'hex')))return false;
  if(typeof replayStore?.claim!=='function')return false;
  return await replayStore.claim(nonce,new Date(Number(timestamp)+WINDOW_MS))===true;
 }catch{return false;}
}
function postgresReplayStore(database){
 return {claim:async(nonce,expiresAt)=>{
  const nonceHash=createHash('sha256').update(nonce).digest('hex');
  const result=await database.raw('INSERT INTO public.a2_guest_internal_nonce (nonce_hash, expires_at) VALUES (?, ?) ON CONFLICT DO NOTHING RETURNING nonce_hash',[nonceHash,expiresAt]);
  return result.rows.length===1;
 }};
}
module.exports={sign,verify,postgresReplayStore,WINDOW_MS};
