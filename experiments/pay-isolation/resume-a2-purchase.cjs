'use strict';
const assert=require('node:assert/strict');
async function resume(input) {
  let db,stage='preflight',submitted=false,sessionId;
  try {
    assert.match(input.eventId,/^evt_[A-Za-z0-9]+$/);assert.match(input.paymentIntent,/^pi_[A-Za-z0-9]+$/);
    assert.equal(process.env.MVDW_PAY_PROTECTION_ENABLED,'true');assert.equal(process.env.STRIPE_CHECKOUT_ENVIRONMENT,'test');
    assert.ok(/^(sk|rk)_test_/.test(process.env.STRIPE_API_KEY||''));assert.ok(/^whsec_/.test(process.env.STRIPE_WEBHOOK_SECRET||''));
    const url=new URL(process.env.DATABASE_URL);
    assert.equal(url.hostname,'postgres');assert.equal(url.pathname,'/medusa');assert.equal(url.username,'mvdw_capture_app');
    const Stripe=require('stripe'),stripe=new Stripe(process.env.STRIPE_API_KEY,{timeout:5000,maxNetworkRetries:0});
    const event=await stripe.events.retrieve(input.eventId);
    assert.equal(event.id,input.eventId);assert.equal(event.livemode,false);assert.ok(!event.account);
    assert.equal(event.type,'checkout.session.completed');
    sessionId=event.data.object.id;
    const session=await stripe.checkout.sessions.retrieve(sessionId);
    assert.equal(session.id,sessionId);assert.equal(session.livemode,false);assert.equal(session.payment_status,'paid');
    assert.equal(session.payment_intent,input.paymentIntent);assert.equal(event.data.object.payment_intent,input.paymentIntent);
    assert.equal(session.amount_total,18800);assert.equal(session.currency,'eur');
    const intent=await stripe.paymentIntents.retrieve(input.paymentIntent,{expand:['latest_charge']});
    assert.equal(intent.id,input.paymentIntent);assert.equal(intent.livemode,false);assert.equal(intent.status,'succeeded');
    assert.equal(intent.amount_received,18800);assert.equal(intent.currency,'eur');
    assert.equal(intent.latest_charge.captured,true);assert.equal(intent.latest_charge.amount_refunded,0);
    const cartId=session.metadata?.medusa_cart_id,paymentSessionId=session.metadata?.medusa_payment_session_id;
    assert.match(cartId||'',/^cart_[A-Za-z0-9_-]+$/);assert.match(paymentSessionId||'',/^payses_[A-Za-z0-9_-]+$/);
    const {Client}=require('pg');db=new Client({connectionString:url.toString(),connectionTimeoutMillis:5000});await db.connect();
    await db.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s';");
    const association=(await db.query(`SELECT s.id FROM payment_session s JOIN cart_payment_collection cp ON cp.payment_collection_id=s.payment_collection_id
      JOIN cart c ON c.id=cp.cart_id WHERE s.id=$1 AND cp.cart_id=$2 AND s.data->>'id'=$3 AND s.provider_id='pp_stripe-checkout_stripe-checkout'
      AND s.amount=188 AND s.currency_code='eur' AND s.status='pending' AND s.deleted_at IS NULL AND cp.deleted_at IS NULL
      AND c.deleted_at IS NULL AND c.completed_at IS NULL AND c.customer_id IS NOT NULL`,[paymentSessionId,cartId,sessionId])).rows;
    assert.equal(association.length,1);
    for(const [sql,args] of [
      ['SELECT order_id FROM order_cart WHERE cart_id=$1 AND deleted_at IS NULL',[cartId]],
      ['SELECT id FROM payment WHERE payment_session_id=$1 AND deleted_at IS NULL',[paymentSessionId]],
      ['SELECT state FROM reconciliation_checkout_receipt WHERE stripe_session_id=$1',[sessionId]]
    ])assert.equal((await db.query(sql,args)).rows.length,0);
    await db.query('COMMIT');
    console.log('A2_RESUME_PREFLIGHT=SUCCESS');
    stage='single-submission';
    const payload=JSON.stringify(event);
    // Local test-only redelivery of the API-retrieved event, signed with the
    // configured test endpoint secret. Never calls Stripe's resend/create APIs.
    const signature=stripe.webhooks.generateTestHeaderString({payload,secret:process.env.STRIPE_WEBHOOK_SECRET});
    submitted=true;
    const status=await new Promise((resolve,reject)=>{
      const request=require('node:http').request({hostname:'127.0.0.1',port:9000,path:'/hooks/stripe-checkout',method:'POST',
        headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload),'stripe-signature':signature}},response=>{
        response.resume();response.on('end',()=>resolve(response.statusCode));
      });request.setTimeout(90000,()=>request.destroy(Error('RESPONSE_UNKNOWN')));request.on('error',reject);request.end(payload);
    });
    console.log('A2_RESUME_HTTP='+status);
    if(status!==200)process.exitCode=1;
  } catch(error) {
    console.error(`A2_RESUME_FAILED stage=${stage} submitted=${submitted} code=${/^[A-Za-z0-9_]{2,64}$/.test(error.code||'')?error.code:'VALIDATION_FAILED'}`);
    process.exitCode=1;
  } finally {
    if(db && submitted && sessionId) {
      try {
        const receipt=(await db.query('SELECT state,order_id,last_code,attempts FROM reconciliation_checkout_receipt WHERE stripe_session_id=$1',[sessionId])).rows;
        console.log('A2_RESUME_RECEIPT='+JSON.stringify(receipt));
        console.log('A2_RESUME_NO_AUTOMATIC_RETRY=True');
      }catch{console.log('A2_RESUME_STATE=UNKNOWN');}
    }
    if(db)await db.end();
  }
}
module.exports={resume};
