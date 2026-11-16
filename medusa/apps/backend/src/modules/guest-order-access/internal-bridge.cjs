'use strict';
// Prepared internal handler: never registered as a Medusa route by this module.
const {verify}=require('./internal-auth.cjs');
const {createHash}=require('node:crypto');
function createInternalGuestHandler({secret,replayStore,limiter,exchange,read,firstAccess}){
 if(typeof limiter?.take!=='function'||typeof exchange!=='function'||typeof read!=='function')throw Error('GUEST_BRIDGE_CONFIGURATION_INVALID');
 return async ({method,path,headers,body})=>{
  if(!await verify({secret,method,path,headers,body,replayStore}))return {status:401,body:{error:'internal_unauthorized'}};
  let input;
  try{input=JSON.parse(body.toString('utf8'));}catch{return {status:400,body:{error:'invalid_request'}};}
  if(!input||typeof input!=='object'||Array.isArray(input))return {status:400,body:{error:'invalid_request'}};
  try{
   if(method==='POST'&&path==='/internal/guest/first-access'){
    if(typeof firstAccess!=='function')return {status:503,body:{error:'internal_unavailable'}};
    if(typeof input.cartId!=='string'||!/^cart_[A-Za-z0-9_-]{1,120}$/.test(input.cartId)||
       typeof input.stripeSessionId!=='string'||!/^cs_[A-Za-z0-9_]{1,240}$/.test(input.stripeSessionId))return {status:400,body:{error:'invalid_request'}};
    const quota=await limiter.take(input.clientIp,'order_'+createHash('sha256').update(input.cartId).digest('hex'));
    if(!quota.allowed)return {status:429,body:{error:'exchange_temporarily_limited',retryAfterSeconds:quota.retryAfterSeconds}};
    return {status:200,body:{access:await firstAccess(input)}};
   }
   if(typeof input.orderId!=='string')return {status:400,body:{error:'invalid_request'}};
   if(method==='POST'&&path==='/internal/guest/exchange'){
    const quota=await limiter.take(input.clientIp,input.orderId);
    if(!quota.allowed)return {status:429,body:{error:'exchange_temporarily_limited',retryAfterSeconds:quota.retryAfterSeconds}};
    return {status:200,body:{session:await exchange(input.orderId,input.token)}};
   }
   if(method==='POST'&&path==='/internal/guest/read')return {status:200,body:{view:await read(input.orderId,input.session)}};
   return {status:404,body:{error:'not_found'}};
  }catch{return {status:503,body:{error:'internal_unavailable'}};}
 };
}
module.exports={createInternalGuestHandler};
