'use strict';
const assert = require('node:assert/strict');
const {RefundRecovery,currentRefundOperation}=require('./refund-recovery.cjs');

// Real Medusa Payment service and PostgreSQL. Only the external provider call
// is replaced. The separate SQL ledger models effects retained by that provider.
async function verifyRefundRecovery(payment, database, phase) {
  assert.ok(['fail','resume'].includes(phase));
  let paymentId;
  if (phase==='fail') {
  const collection = await payment.createPaymentCollections({currency_code:'eur',amount:100});
  const session = await payment.createPaymentSession(collection.id,{
    provider_id:'pp_system_default',currency_code:'eur',amount:100,data:{}
  });
  const authorized = await payment.authorizePaymentSession(session.id,{});
  await payment.capturePayment({payment_id:authorized.id});
  paymentId=authorized.id;
  } else {
    const operation=(await database.raw('SELECT payment_id FROM reconciliation_refund_operation WHERE operation_id=?',['lab_refund_recovery'])).rows[0];
    assert.ok(operation,'Durable operation missing after restart');
    paymentId=operation.payment_id;
  }
  const provider = payment.paymentProviderService_;
  assert.equal(typeof provider?.refundPayment,'function','Provider boundary unavailable');
  const original = provider.refundPayment;
  let responseLost = phase==='resume';
  provider.refundPayment = async (providerId, input) => {
    assert.equal(providerId,'pp_system_default');
    const recovery=currentRefundOperation();
    assert.ok(recovery,'Durable refund context missing');
    const key = recovery.key;
    assert.ok(typeof key==='string' && key.length>0,'Refund idempotency key missing');
    await database.raw(
      'insert into a2_refund_provider_ledger (idempotency_key) values (?) on conflict do nothing',[key]
    );
    if (!responseLost) {
      responseLost=true;
      const error=new Error('Simulated response loss after provider effect');
      error.code='A2_RESPONSE_LOST';
      throw error;
    }
    await recovery.confirm(input.context.idempotency_key);
    return {data:input.data};
  };
  try {
    const request={operation_id:'lab_refund_recovery',payment_id:paymentId,amount:40};
    if (phase==='fail') {
    await assert.rejects(new RefundRecovery(database).refund(payment,request));
    assert.equal((await database.raw('select count(*)::int n from a2_refund_provider_ledger')).rows[0].n,1);
    console.log('PAY02_DURABLE_FAILURE=SUCCESS');
    return;
    }
    // Fresh coordinator, same database: no state from the failed attempt is reused.
    await new RefundRecovery(database).refund(payment,request);
    await new RefundRecovery(database).refund(payment,request);
    await Promise.all([
      new RefundRecovery(database).refund(payment,request).catch(e=>{if(e.code!=='REFUND_IN_PROGRESS')throw e;}),
      new RefundRecovery(database).refund(payment,request).catch(e=>{if(e.code!=='REFUND_IN_PROGRESS')throw e;})
    ]);
    const effects=(await database.raw('select count(*)::int n from a2_refund_provider_ledger')).rows[0].n;
    if (effects!==1) {
      const error=new Error('Repeated refund produced multiple simulated external effects');
      error.code='PAY02_DUPLICATE_EFFECT';
      throw error;
    }
    const saved=await payment.retrievePayment(paymentId,{relations:['refunds']});
    assert.equal(saved.refunds.length,1);
    const operation=(await database.raw('select state,attempts from reconciliation_refund_operation where operation_id=?',[request.operation_id])).rows[0];
    assert.equal(operation.state,'completed');
    assert.equal(operation.attempts,2);
    // Simulate a process stopping after the native refund committed but before
    // the coordinator's final acknowledgement.
    await database.raw("UPDATE reconciliation_refund_operation SET state='provider_confirmed' WHERE operation_id=?",[request.operation_id]);
    await new RefundRecovery(database).refund(payment,request);
    await assert.rejects(new RefundRecovery(database).refund(payment,{...request,amount:41}),{code:'REFUND_OPERATION_CONFLICT'});
    const partial={operation_id:'lab_refund_second_partial',payment_id:paymentId,amount:60};
    await Promise.all([
      new RefundRecovery(database).refund(payment,partial).catch(e=>{if(e.code!=='REFUND_IN_PROGRESS')throw e;}),
      new RefundRecovery(database).refund(payment,partial).catch(e=>{if(e.code!=='REFUND_IN_PROGRESS')throw e;})
    ]);
    await new RefundRecovery(database).refund(payment,partial);
    assert.equal((await database.raw('select count(*)::int n from a2_refund_provider_ledger')).rows[0].n,2);
    assert.equal((await payment.retrievePayment(paymentId,{relations:['refunds']})).refunds.length,2);
    console.log('PAY02_NATIVE_RESPONSE_LOSS_RECOVERY=SUCCESS');
  } finally {
    provider.refundPayment=original;
  }
}
module.exports={verifyRefundRecovery};
