'use strict';
const assert=require('node:assert/strict');
const {completeCartWithCompensation:complete}=require('./complete-cart.js');
const {CartCompensation}=require('./cart-compensation.js');
const {currentRefundOperation}=require('./refund-recovery.cjs');
const {processConfirmedEvent}=require('./pay01-event-handler.cjs');
const {signedConfirmation}=require('./pay01-signed-webhook.cjs');

async function fixture(container,db,phase) {
  const channel=await container.resolve('sales_channel').createSalesChannels({name:'A2 '+phase});
  const product=await container.resolve('product').createProducts({
    title:'Fiction '+phase,status:'published',options:[{title:'Size',values:['One']}],
    variants:[{title:'One',manage_inventory:false,options:{Size:'One'}}]
  });
  const link=container.resolve('link');
  await link.create({product:{product_id:product.id},sales_channel:{sales_channel_id:channel.id}});
  const cart=await container.resolve('cart').createCarts({
    currency_code:'eur',sales_channel_id:channel.id,email:'workflow@example.invalid',
    items:[{title:'Fiction',variant_id:product.variants[0].id,quantity:1,unit_price:100,requires_shipping:false}]
  });
  const payment=container.resolve('payment');
  const collection=await payment.createPaymentCollections({amount:100,currency_code:'eur'});
  await link.create({cart:{cart_id:cart.id},payment:{payment_collection_id:collection.id}});
  const session=await payment.createPaymentSession(collection.id,{provider_id:'pp_system_default',amount:100,currency_code:'eur',data:{}});
  let paymentId='pay_uncreated';
  if(phase!=='success') {
    const captured=await payment.authorizePaymentSession(session.id,{});
    await payment.capturePayment({payment_id:captured.id});
    paymentId=captured.id;
  }
  const row={cart_id:cart.id,payment_id:paymentId,session_id:session.id};
  await db.raw('INSERT INTO a2_cart_workflow_fixture(phase,cart_id,payment_id) VALUES (?,?,?)',[phase,row.cart_id,row.payment_id]);
  return row;
}

async function verifyCompletion(container,db,phase) {
  const row=phase==='resume'
    ? (await db.raw("SELECT cart_id,payment_id FROM a2_cart_workflow_fixture WHERE phase='fail'")).rows[0]
    : await fixture(container,db,phase);
  assert.ok(row);
  if(phase==='success') {
    const verified=await signedConfirmation(container,row);
    const invoke=()=>processConfirmedEvent({
      container,database:db,complete,
      verify:async()=>verified
    },{});
    const results=await Promise.allSettled([invoke(),invoke()]);
    assert.ok(results.some(r=>r.status==='fulfilled'));
    for(const result of results) if(result.status==='rejected') assert.equal(result.reason.code,'CART_OPERATION_IN_PROGRESS');
    const first=await invoke(),second=await invoke();
    assert.ok(first.result.id);assert.equal(first.result.id,second.result.id);
    assert.equal((await db.raw('SELECT count(*)::int n FROM order_cart WHERE cart_id=? AND deleted_at IS NULL',[row.cart_id])).rows[0].n,1);
    assert.equal((await db.raw('SELECT count(*)::int n FROM payment WHERE payment_session_id=? AND captured_at IS NOT NULL AND deleted_at IS NULL',[row.session_id])).rows[0].n,1);
    console.log('PAY01_COMPLETE_CART_UNIQUENESS=SUCCESS');
    console.log('PAY01_SIMULATED_EVENT_ORCHESTRATION=SUCCESS');
    return;
  }
  const payment=container.resolve('payment'),provider=payment.paymentProviderService_;
  const original=provider.refundPayment;
  provider.refundPayment=async (id,input)=>{
    assert.equal(id,'pp_system_default');
    const context=currentRefundOperation();assert.ok(context);
    await db.raw('INSERT INTO a2_refund_provider_ledger(idempotency_key) VALUES (?) ON CONFLICT DO NOTHING',[context.key]);
    if(phase==='fail')throw Object.assign(Error('Simulated lost response'),{code:'A2_RESPONSE_LOST'});
    await context.confirm(input.context.idempotency_key);
    return {data:input.data};
  };
  try {
    if(phase==='fail') {
      await assert.rejects(complete(container,db,row.cart_id,row.payment_id));
      const saved=(await db.raw('SELECT state FROM reconciliation_refund_operation WHERE payment_id=?',[row.payment_id])).rows[0];
      assert.ok(saved,'Native compensation did not persist its intent');
      assert.equal(saved.state,'pending');
      console.log('PAY01_COMPLETE_CART_FAILURE=SUCCESS');
    } else {
      const competing=await Promise.allSettled([
        new CartCompensation(db).compensate(payment,row.cart_id,row.payment_id),
        complete(container,db,row.cart_id,row.payment_id)
      ]);
      assert.equal(competing[1].status,'rejected');
      assert.ok(['CART_OPERATION_IN_PROGRESS','PAYMENT_COMPENSATION_PENDING','PAYMENT_COMPENSATED'].includes(competing[1].reason.code));
      if(competing[0].status==='rejected') assert.ok(['CART_OPERATION_IN_PROGRESS','REFUND_IN_PROGRESS'].includes(competing[0].reason.code));
      await new CartCompensation(db).compensate(payment,row.cart_id,row.payment_id);
      await assert.rejects(complete(container,db,row.cart_id,row.payment_id),{code:'PAYMENT_COMPENSATED'});
      assert.equal((await db.raw('SELECT count(*)::int n FROM order_cart WHERE cart_id=? AND deleted_at IS NULL',[row.cart_id])).rows[0].n,0);
      assert.equal((await payment.retrievePayment(row.payment_id,{relations:['refunds']})).refunds.length,1);
      console.log('PAY01_COMPLETE_CART_COMPENSATED=SUCCESS');
    }
  } finally {provider.refundPayment=original;}
}
module.exports={verifyCompletion};
