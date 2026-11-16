'use strict';
// Prepared protocol only: callers must authenticate the cart proof and supply a
// transactional store which serializes ALL access mutations for the order.
// Under that lock it must recheck exact cart/session/order correlation and
// financial finalization; history must include revoked and deleted records.
// The caller must supply a dedicated secret distinct from other protocol keys.
const {createHash,createHmac,timingSafeEqual}=require('node:crypto');
const TOKEN_DAYS=90;
const identifier=x=>typeof x==='string' && x.length>0 && x.length<=255 && !/[\x00-\x1f\x7f]/.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
function createFirstGuestAccess({secret,store,now=()=>new Date()}) {
 if(typeof secret!=='string'||Buffer.byteLength(secret)<32||typeof store?.withCorrelatedOrderLock!=='function')throw Error('GUEST_FIRST_ACCESS_CONFIGURATION_INVALID');
 return async ({cartId,stripeSessionId})=>{
  if(!identifier(cartId)||!identifier(stripeSessionId))return null;
  return store.withCorrelatedOrderLock(cartId,stripeSessionId,async (tx,orderId)=>{
   if(!identifier(orderId)||!await tx.isFinalizedGuestOrder(cartId,stripeSessionId,orderId))return null;
   const token=createHmac('sha256',secret).update(JSON.stringify(['guest-first-access-v1',cartId,stripeSessionId,orderId])).digest('base64url');
   const tokenHash=hash(token),date=now();
   if(!(date instanceof Date)||!Number.isFinite(date.getTime()))throw Error('GUEST_FIRST_ACCESS_UNAVAILABLE');
   const existing=await tx.findAccessHistory(orderId);
   if(existing.length){
    // Never resurrect a revoked or expired token, nor overwrite any other access.
    if(existing.length!==1)return null;
    const record=existing[0],stored=record.token_hash;
    if(typeof stored!=='string'||!/^[a-f0-9]{64}$/.test(stored)||
       !timingSafeEqual(Buffer.from(stored,'hex'),Buffer.from(tokenHash,'hex'))||record.revoked_at||record.deleted_at||
       !Number.isFinite(+new Date(record.expires_at))||+new Date(record.expires_at)<=+date)return null;
    return {orderId,token,expiresAt:new Date(record.expires_at)};
   }
   const expiresAt=new Date(date);expiresAt.setUTCDate(expiresAt.getUTCDate()+TOKEN_DAYS);
   await tx.createAccess({order_id:orderId,token_hash:tokenHash,expires_at:expiresAt,revoked_at:null});
   return {orderId,token,expiresAt};
  });
 };
}
module.exports={createFirstGuestAccess};
