'use strict';
const assert=require('node:assert/strict');
async function verifyGuestAccess(database,cartId) {
  const {createGuestAccessLabService}=require('./guest-access/service.js');
  const service=createGuestAccessLabService(database);
  const order=(await database.raw('SELECT o.id,o.status,o.customer_id FROM public."order" o JOIN order_cart oc ON oc.order_id=o.id WHERE oc.cart_id=? AND oc.deleted_at IS NULL',[cartId])).rows[0];
  assert.equal(order.status,'pending');assert.equal(order.customer_id,null);
  const customer=(await database.raw('SELECT c.id FROM customer c JOIN public."order" o ON o.email=c.email WHERE o.id=? AND c.deleted_at IS NULL',[order.id])).rows[0];
  assert.ok(customer);
  const access=await service.issue(order.id),session=await service.exchange(order.id,access.token);
  assert.ok(session);assert.equal(await service.verifySession(order.id,session.token),true);
  assert.equal(await service.verify(order.id,access.token),true);
  const stored=(await database.raw('SELECT token_hash FROM guest_order_access WHERE order_id=? AND revoked_at IS NULL',[order.id])).rows;
  assert.equal(stored.length,1);assert.notEqual(stored[0].token_hash,access.token);
  // Corrupt only fictional evidence in a transaction, then roll it back.
  for(const mutation of [
    ["UPDATE reconciliation_checkout_receipt SET state='pending' WHERE order_id=?",[order.id]],
    ["UPDATE reconciliation_checkout_receipt SET amount_minor=amount_minor+1 WHERE order_id=?",[order.id]],
    ["UPDATE reconciliation_checkout_receipt SET currency='usd' WHERE order_id=?",[order.id]],
    ["UPDATE reconciliation_checkout_receipt SET payment_session_id='payses_wrong' WHERE order_id=?",[order.id]],
    ["UPDATE order_payment_collection SET deleted_at=now() WHERE order_id=?",[order.id]],
    ["UPDATE public.\"order\" SET customer_id=? WHERE id=?",[customer.id,order.id]],
    ["UPDATE public.\"order\" SET status='canceled' WHERE id=?",[order.id]],
  ]) {
    const rollback=Error('fictional rollback');
    try { await database.transaction(async trx=>{
      await trx.raw(...mutation);
      const changed=createGuestAccessLabService(trx);
      await assert.rejects(changed.issue(order.id));
      assert.equal(await changed.verify(order.id,access.token),false);
      assert.equal(await changed.exchange(order.id,access.token),null);
      assert.equal(await changed.verifySession(order.id,session.token),false);
      throw rollback;
    }); } catch(error){if(error!==rollback)throw error;}
  }
  assert.equal(await service.verifySession(order.id,session.token),true);
  await service.renew(order.id);
  assert.equal(await service.verify(order.id,access.token),false);
  assert.equal(await service.verifySession(order.id,session.token),false);
  console.log('PAY_GUEST_ACCESS_ELIGIBILITY=SUCCESS');
}
module.exports={verifyGuestAccess};
