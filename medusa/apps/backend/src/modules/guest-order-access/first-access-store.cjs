'use strict';
const {randomUUID}=require('node:crypto');
const {finalizedSql}=require('./financial-proof.cjs');

// No schema creation here. Reuse PAY's cart lock and the access service's order
// lock, in that order. The transaction commits before any credential is returned.
function postgresFirstAccessStore(database){
 return {withCorrelatedOrderLock:(cartId,stripeSessionId,callback)=>database.transaction(async tx=>{
  await tx.raw("SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s'");
  await tx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?,0))',['cart-completion:'+cartId]);
  const receipts=(await tx.raw('SELECT order_id FROM reconciliation_checkout_receipt WHERE cart_id=? AND stripe_session_id=? FOR UPDATE',[cartId,stripeSessionId])).rows;
  if(receipts.length!==1||!receipts[0].order_id)return null;
  const orderId=receipts[0].order_id;
  await tx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?,0))',[orderId]);
  // Lock native financial records too; access history is serialized by the
  // order lock shared with renew/revoke/exchange. No deleted history is hidden.
  await tx.raw(`SELECT o.id FROM "order" o WHERE o.id=? FOR UPDATE`,[orderId]);
  await tx.raw(`SELECT p.id FROM payment p JOIN reconciliation_checkout_receipt r ON r.payment_collection_id=p.payment_collection_id
    WHERE r.cart_id=? AND r.stripe_session_id=? FOR UPDATE OF p`,[cartId,stripeSessionId]);
  for(const sql of [
   'SELECT c.id FROM cart c WHERE c.id=? FOR SHARE OF c',
   'SELECT x.order_id FROM order_cart x WHERE x.cart_id=? FOR SHARE OF x',
   'SELECT x.cart_id FROM cart_payment_collection x WHERE x.cart_id=? FOR SHARE OF x',
   `SELECT x.order_id FROM order_payment_collection x JOIN order_cart oc ON oc.order_id=x.order_id WHERE oc.cart_id=? FOR SHARE OF x`,
   `SELECT x.id FROM payment_collection x JOIN cart_payment_collection cp ON cp.payment_collection_id=x.id WHERE cp.cart_id=? FOR SHARE OF x`,
   `SELECT x.id FROM capture x JOIN payment p ON p.id=x.payment_id JOIN cart_payment_collection cp ON cp.payment_collection_id=p.payment_collection_id WHERE cp.cart_id=? FOR SHARE OF x`,
  ])await tx.raw(sql,[cartId]);
  return callback({
   isFinalizedGuestOrder:async(c,s,o)=>{
    if(c!==cartId||s!==stripeSessionId||o!==orderId)return false;
    const rows=(await tx.raw(`SELECT "order".id, ${finalizedSql} FROM "order"
      WHERE "order".id=? AND "order".customer_id IS NULL AND "order".deleted_at IS NULL
      AND "order".status IN ('pending','completed')
      AND EXISTS (SELECT 1 FROM reconciliation_checkout_receipt r WHERE r.order_id="order".id AND r.cart_id=? AND r.stripe_session_id=?)`,[orderId,cartId,stripeSessionId])).rows;
    return rows.length===1&&rows[0].a2_finalized===true;
   },
   findAccessHistory:async id=>{
    if(id!==orderId)throw Error('GUEST_FIRST_ACCESS_UNAVAILABLE');
    return (await tx.raw('SELECT * FROM guest_order_access WHERE order_id=? FOR UPDATE',[orderId])).rows;
   },
   createAccess:async record=>{
    if(record.order_id!==orderId)throw Error('GUEST_FIRST_ACCESS_UNAVAILABLE');
    await tx('guest_order_access').insert({id:'goa_'+randomUUID().replaceAll('-',''),...record});
   },
  },orderId);
 })};
}
module.exports={postgresFirstAccessStore};
