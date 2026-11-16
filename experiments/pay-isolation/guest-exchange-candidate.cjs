'use strict';
// Laboratory wiring only. The caller must keep the returned session credential private.
const {guardedExchange}=require('./guest-exchange-limits.cjs');

function createGuestExchange({resolveAddress,limiter,service}) {
  if(typeof resolveAddress!=='function'||typeof limiter?.take!=='function'||typeof service?.exchange!=='function') {
    throw Error('GUEST_EXCHANGE_CONFIGURATION_INVALID');
  }
  return ({req,orderId,token})=>guardedExchange({
    req,orderId,token,resolveAddress,limiter,
    exchange:(id,credential)=>service.exchange(id,credential),
  });
}
module.exports={createGuestExchange};
