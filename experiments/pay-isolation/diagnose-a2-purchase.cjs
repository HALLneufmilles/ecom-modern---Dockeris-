'use strict';
const assert=require('node:assert/strict');
async function diagnose(input) {
  let db,stage='input';
  try {
    assert.match(input.paymentIntent,/^pi_[A-Za-z0-9]+$/);
    assert.ok(/^(sk|rk)_test_/.test(process.env.STRIPE_API_KEY||''));
    assert.equal(process.env.MVDW_PAY_PROTECTION_ENABLED,'true');
    const url=new URL(process.env.DATABASE_URL);
    assert.equal(url.hostname,'postgres');assert.equal(url.pathname,'/medusa');assert.equal(url.username,'mvdw_capture_app');
    const Stripe=require('stripe');
    const stripe=new Stripe(process.env.STRIPE_API_KEY,{timeout:5000,maxNetworkRetries:0});
    stage='stripe-intent-read';
    const intent=await stripe.paymentIntents.retrieve(input.paymentIntent,{expand:['latest_charge']});
    stage='stripe-intent-validation';
    assert.equal(intent.id,input.paymentIntent);assert.equal(intent.livemode,false);
    stage='stripe-session-list';
    const sessions=await stripe.checkout.sessions.list({payment_intent:input.paymentIntent,limit:2});
    stage='stripe-session-validation';
    assert.equal(sessions.has_more,false);assert.equal(sessions.data.length,1);
    const session=sessions.data[0];
    assert.equal(session.livemode,false);
    assert.equal(typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent.id,intent.id);
    stage='stripe-refund-list';
    const refunds=await stripe.refunds.list({payment_intent:intent.id,limit:10});
    const charge=intent.latest_charge;
    const emit=(name,value)=>console.log('A2_PURCHASE_'+name+'='+JSON.stringify(value));
    emit('STRIPE',{payment_intent:intent.id,status:intent.status,amount:intent.amount,amount_received:intent.amount_received,
      currency:intent.currency,session_id:session.id,payment_status:session.payment_status,
      amount_total:session.amount_total,amount_refunded:charge && typeof charge==='object'?charge.amount_refunded:null,
      refunds:refunds.data.map(r=>({id:r.id,status:r.status,amount:r.amount,currency:r.currency})),refunds_truncated:refunds.has_more});
    stage='stripe-metadata-validation';
    const metadata=session.metadata||{};
    const cartId=metadata.medusa_cart_id,sessionId=metadata.medusa_payment_session_id;
    assert.match(cartId||'',/^cart_[A-Za-z0-9_-]+$/);assert.match(sessionId||'',/^payses_[A-Za-z0-9_-]+$/);
    emit('ROUTING',{expected_checkout_endpoint:'/hooks/stripe-checkout',
      native_session_marker_present:!!intent.metadata?.session_id,
      checkout_session_marker_present:!!sessionId,
      return_origin:session.success_url?new URL(session.success_url).origin:null});
    stage='postgres-read';
    const {Client}=require('pg');
    db=new Client({connectionString:url.toString(),application_name:'a2-purchase-read-only-diagnostic',connectionTimeoutMillis:5000});
    await db.connect();
    await db.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s';");
    assert.deepEqual((await db.query('SELECT current_database() db,current_user usr')).rows[0],{db:'medusa',usr:'mvdw_capture_app'});
    const query=async(name,sql,params)=>emit(name,(await db.query(sql,params)).rows);
    await query('CART','SELECT id,completed_at,(customer_id IS NOT NULL) AS has_customer FROM cart WHERE id=$1',[cartId]);
    await query('SESSION',`SELECT id,provider_id,status,amount,currency_code,(deleted_at IS NOT NULL) deleted,
      (data->>'id'=$2) stripe_session_matches FROM payment_session WHERE id=$1`,[sessionId,session.id]);
    await query('ORDER','SELECT order_id FROM order_cart WHERE cart_id=$1 AND deleted_at IS NULL',[cartId]);
    await query('PAYMENT',`SELECT p.id,p.captured_at,p.canceled_at,
      (SELECT count(*)::int FROM refund r WHERE r.payment_id=p.id AND r.deleted_at IS NULL) refunds
      FROM payment p WHERE p.payment_session_id=$1 AND p.deleted_at IS NULL`,[sessionId]);
    await query('RECEIPT','SELECT state,last_code,attempts,order_id,updated_at FROM reconciliation_checkout_receipt WHERE stripe_session_id=$1',[session.id]);
    await query('COMPENSATION',`SELECT o.operation_id,o.state,o.attempts,e.stripe_refund_id,e.stripe_status
      FROM reconciliation_refund_operation o JOIN payment p ON p.id=o.payment_id
      LEFT JOIN reconciliation_stripe_refund e ON e.operation_id=o.operation_id WHERE p.payment_session_id=$1`,[sessionId]);
    await query('ADMIN_REFUND',`SELECT a.native_refund_id,a.stripe_refund_id,a.stripe_status FROM reconciliation_admin_refund a
      JOIN payment p ON p.id=a.payment_id WHERE p.payment_session_id=$1`,[sessionId]);
    await db.query('COMMIT');
    console.log('A2_PURCHASE_READ_ONLY=SUCCESS');
  } catch(error) {
    const code=/^[A-Za-z0-9_]{2,64}$/.test(error.code||'')?error.code:'VALIDATION_FAILED';
    const type=/^[A-Za-z]{2,64}$/.test(error.type||'')?error.type:'Unknown';
    const status=Number.isInteger(error.statusCode) && error.statusCode>=100 && error.statusCode<=599?error.statusCode:0;
    console.error(`A2_PURCHASE_DIAG_FAILED stage=${stage} code=${code} type=${type} http=${status}`);
    process.exitCode=1;
  } finally {if(db)await db.end();}
}
module.exports={diagnose};
