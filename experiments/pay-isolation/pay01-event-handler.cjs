'use strict';

// Laboratory orchestration. The verifier is the simulated provider boundary.
// This module is not registered as a Medusa subscriber or HTTP endpoint.
async function processConfirmedEvent({container,database,verify,complete,lock},event) {
  const confirmed=await verify(event);
  if(confirmed?.action!=='successful' || !/^payses_[A-Za-z0-9_-]+$/.test(confirmed.session_id||'') ||
     typeof confirmed.amount!=='number' || !Number.isFinite(confirmed.amount) || confirmed.amount<=0 ||
     !/^[a-z]{3}$/.test(confirmed.currency||'')) {
    throw Object.assign(Error('Unconfirmed payment event'),{code:'EVENT_NOT_CONFIRMED'});
  }
  const result=await database.raw(`
    SELECT cp.cart_id, s.amount, s.currency_code
    FROM payment_session s
    JOIN cart_payment_collection cp ON cp.payment_collection_id=s.payment_collection_id
    WHERE s.id=? AND s.deleted_at IS NULL AND cp.deleted_at IS NULL
  `,[confirmed.session_id]);
  if(result.rows.length!==1) {
    throw Object.assign(Error('Payment association is not unique'),{code:'PAYMENT_ASSOCIATION_UNCERTAIN'});
  }
  const {cart_id:cartId,amount,currency_code:currency}=result.rows[0];
  if(Number(amount)!==confirmed.amount || currency!==confirmed.currency) {
    throw Object.assign(Error('Confirmed amount or currency differs'),{code:'PAYMENT_AMOUNT_MISMATCH'});
  }
  const withCartLock=lock || require('./cart-lock.js').withCartLock;
  return withCartLock(database,cartId,async()=>{
    const payments=await database.raw('SELECT id,captured_at FROM payment WHERE payment_session_id=? AND deleted_at IS NULL',[confirmed.session_id]);
    if(payments.rows.length>1) throw Object.assign(Error('Multiple payments for session'),{code:'PAYMENT_ASSOCIATION_UNCERTAIN'});
    const service=container.resolve('payment');
    let payment=payments.rows[0];
    if(!payment) payment=await service.authorizePaymentSession(confirmed.session_id,{});
    if(!payment?.id) throw Object.assign(Error('Payment authorization missing'),{code:'PAYMENT_AUTHORIZATION_MISSING'});
    if(!payment.captured_at) await service.capturePayment({payment_id:payment.id});
    return complete(container,database,cartId,payment.id);
  });
}
module.exports={processConfirmedEvent};
