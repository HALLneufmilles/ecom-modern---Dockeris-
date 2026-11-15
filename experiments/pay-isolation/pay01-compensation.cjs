'use strict';
const assert=require('node:assert/strict');
const {CartCompensation}=require('./cart-compensation.js');
const {currentRefundOperation}=require('./refund-recovery.cjs');

async function testCompensation(container,database,phase) {
  const payment=container.resolve('payment');
  const carts=container.resolve('cart');
  let cartId,paymentId;
  if(phase==='fail') {
    const cart=await carts.createCarts({currency_code:'eur',email:'compensation@example.invalid'});
    const collection=await payment.createPaymentCollections({currency_code:'eur',amount:100});
    const session=await payment.createPaymentSession(collection.id,{provider_id:'pp_system_default',amount:100,currency_code:'eur',data:{}});
    const authorized=await payment.authorizePaymentSession(session.id,{});
    await payment.capturePayment({payment_id:authorized.id});
    cartId=cart.id;paymentId=authorized.id;
    await database.raw('INSERT INTO cart_payment_collection(id,cart_id,payment_collection_id) VALUES (?,?,?)',['lab_compensation_link',cartId,collection.id]);
    await assert.rejects(container.resolve('order').createOrders({id:'order_pay01_rejected',currency_code:'eur'}));
    assert.equal((await database.raw("SELECT count(*)::int n FROM public.\"order\" WHERE id='order_pay01_rejected'")).rows[0].n,0);
  } else {
    const saved=(await database.raw("SELECT p.id,cp.cart_id FROM payment p JOIN cart_payment_collection cp ON cp.payment_collection_id=p.payment_collection_id WHERE cp.id='lab_compensation_link'")).rows[0];
    assert.ok(saved);cartId=saved.cart_id;paymentId=saved.id;
  }
  const provider=payment.paymentProviderService_;
  const original=provider.refundPayment;
  provider.refundPayment=async (id,input)=>{
    assert.equal(id,'pp_system_default');
    const context=currentRefundOperation();assert.ok(context);
    await database.raw('INSERT INTO a2_refund_provider_ledger(idempotency_key) VALUES (?) ON CONFLICT DO NOTHING',[context.key]);
    if(phase==='fail')throw Object.assign(new Error('Simulated response loss'),{code:'A2_RESPONSE_LOST'});
    await context.confirm(input.context.idempotency_key);
    return {data:input.data};
  };
  try {
    const recovery=new CartCompensation(database);
    if(phase==='fail') {
      await assert.rejects(recovery.compensate(payment,cartId,paymentId));
      await assert.rejects(recovery.assertPaymentReusable(paymentId),{code:'PAYMENT_COMPENSATION_PENDING'});
      console.log('PAY01_COMPENSATION_PENDING=SUCCESS');
    } else {
      await recovery.compensate(payment,cartId,paymentId);
      await new CartCompensation(database).compensate(payment,cartId,paymentId);
      await assert.rejects(recovery.assertPaymentReusable(paymentId),{code:'PAYMENT_COMPENSATED'});
      assert.equal((await payment.retrievePayment(paymentId,{relations:['refunds']})).refunds.length,1);
      const operation=(await database.raw('SELECT provider_key,state FROM reconciliation_refund_operation WHERE payment_id=?',[paymentId])).rows[0];
      assert.equal(operation.state,'completed');
      assert.equal((await database.raw('SELECT count(*)::int n FROM a2_refund_provider_ledger WHERE idempotency_key=?',[operation.provider_key])).rows[0].n,1);
      assert.equal((await database.raw('SELECT count(*)::int n FROM order_cart WHERE cart_id=?',[cartId])).rows[0].n,0);
      console.log('PAY01_COMPENSATION_POLICY=SUCCESS');
    }
  } finally {provider.refundPayment=original;}
}
module.exports={testCompensation};
