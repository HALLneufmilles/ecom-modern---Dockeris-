'use strict';
const assert=require('node:assert/strict');
const Provider=require('./stripe-provider.js').default;
const {POST,mapStripeBillingAddress}=require('./stripe-webhook.js');
const {installSimulatedStripe,createFixture}=require('./pay01-operational.cjs');
const {recoverCheckoutReceipts}=require('./modules/stripe-reconciliation/checkout-recovery.js');
const {POST:createCartCollection}=require('./api/store/payment-collections/route.js');
const {POST:createCartPaymentSession}=require('./api/store/payment-collections/[id]/payment-sessions/route.js');
const secret='whsec_a2_fictional_only',providerId='pp_stripe-checkout_stripe-checkout';
function response(){return {statusCode:200,status(code){this.statusCode=code;return this;},send(){return this;},sendStatus(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};}
async function verifyCollection(container,database,phase){
  const previous={};
  for(const key of ['MVDW_PAY_PROTECTION_ENABLED','STRIPE_API_KEY','STRIPE_WEBHOOK_SECRET','STRIPE_CHECKOUT_ENVIRONMENT'])previous[key]=process.env[key];
  Object.assign(process.env,{MVDW_PAY_PROTECTION_ENABLED:'true',STRIPE_API_KEY:'sk_test_a2_fictional_only',STRIPE_WEBHOOK_SECRET:secret,STRIPE_CHECKOUT_ENVIRONMENT:'test'});
  const simulation=await installSimulatedStripe(database,false);
  const payment=container.resolve('payment'),providers=payment.paymentProviderService_,originalProvider=providers.retrieveProvider;
  const provider=new Provider({}, {apiKey:'sk_test_a2_fictional_only',webhookSecret:secret,environment:'test'});
  providers.retrieveProvider=function(id){return id===providerId?provider:originalProvider.call(this,id);};
  async function invoke(id){
    const session=await simulation.session(id);
    const event={id:'evt_a2_collection_'+id,object:'event',type:'checkout.session.completed',livemode:false,data:{object:session}};
    const raw=JSON.stringify(event),res=response();
    const signature=simulation.client.webhooks.generateTestHeaderString({payload:raw,secret});
    await POST({scope:container,headers:{'stripe-signature':signature},rawBody:Buffer.from(raw),body:event},res);
    return res.statusCode;
  }
  try {
    if(phase==='fail'){
      const fixture=await createFixture(container,database,'collection');
      assert.equal(await invoke(fixture.stripe_session_id),500);
      const operations=(await database.raw('SELECT o.state FROM reconciliation_refund_operation o JOIN payment p ON p.id=o.payment_id WHERE p.payment_session_id=?',[fixture.session_id])).rows;
      assert.deepEqual(operations,[{state:'completed'}]);
      await recoverCheckoutReceipts(container,simulation.client,mapStripeBillingAddress);
      assert.equal((await database.raw('SELECT state FROM reconciliation_checkout_receipt WHERE stripe_session_id=?',[fixture.stripe_session_id])).rows[0].state,'compensated');
      assert.equal(Number((await database.raw('SELECT count(*) n FROM a2_stripe_session')).rows[0].n),1,'Compensation must not open another Stripe Session on the old collection');
      console.log('PAY_COLLECTION_COMPENSATED_FIXTURE=SUCCESS');return;
    }
    const fixture=(await database.raw("SELECT * FROM a2_operational_fixture WHERE phase='collection'")).rows[0];
    assert.ok(fixture);
    const old=(await database.raw('SELECT p.id,p.payment_collection_id FROM payment p WHERE p.payment_session_id=?',[fixture.session_id])).rows[0];
    const original=await payment.retrievePayment(old.id,{relations:['captures','refunds']});
    const item=(await database.raw('SELECT id FROM cart_line_item WHERE cart_id=? AND deleted_at IS NULL',[fixture.cart_id])).rows[0];
    await container.resolve('cart').updateLineItems(item.id,{unit_price:99});
    await require('@medusajs/medusa/core-flows').refreshPaymentCollectionForCartWorkflow(container).run({input:{cart_id:fixture.cart_id}});
    const request={scope:container,body:{cart_id:fixture.cart_id},queryConfig:{fields:['id','amount','currency_code','payment_sessions.*']}};
    const attempts=await Promise.allSettled([createCartCollection(request,response()),createCartCollection(request,response())]);
    assert.ok(attempts.some(r=>r.status==='fulfilled'));
    for(const r of attempts.filter(r=>r.status==='rejected'))assert.equal(r.reason.code,'CART_OPERATION_IN_PROGRESS');
    const res=response();await createCartCollection(request,res);
    const collection=res.body.payment_collection;
    assert.notEqual(collection.id,old.payment_collection_id);assert.equal(Number(collection.amount),99);
    await assert.rejects(createCartPaymentSession({...request,params:{id:old.payment_collection_id}},response()),{code:'CHECKOUT_ASSOCIATION_UNCERTAIN'});
    const customer=(await database.raw('SELECT customer_id FROM cart WHERE id=?',[fixture.cart_id])).rows[0].customer_id;
    const sessionRes=response();
    await createCartPaymentSession({...request,params:{id:collection.id},auth_context:{actor_id:customer},body:{provider_id:providerId,
      data:{cart_id:fixture.cart_id,payment_collection_id:collection.id,expected_total:99,currency_code:'eur',
        line_items:[{name:'Fiction',quantity:1,unit_amount:99}],success_url:'https://example.invalid/success',cancel_url:'https://example.invalid/cancel'}}},sessionRes);
    const session=sessionRes.body.payment_collection.payment_sessions[0];
    await database.raw('UPDATE a2_stripe_session SET payload=payload || ?::jsonb WHERE id=?',[JSON.stringify({status:'complete',payment_status:'paid'}),session.data.id]);
    const completed=await Promise.all([invoke(session.data.id),invoke(session.data.id)]);
    assert.ok(completed.includes(200));assert.ok(completed.every(code=>[200,500].includes(code)));
    assert.equal(await invoke(session.data.id),200);
    const receiptsBefore=(await database.raw('SELECT * FROM reconciliation_checkout_receipt WHERE stripe_session_id=?',[fixture.stripe_session_id])).rows;
    assert.equal(await invoke(fixture.stripe_session_id),200,'Historical compensated webhook must not target the new Order');
    assert.deepEqual((await database.raw('SELECT * FROM reconciliation_checkout_receipt WHERE stripe_session_id=?',[fixture.stripe_session_id])).rows,receiptsBefore);
    const orders=(await database.raw('SELECT order_id FROM order_cart WHERE cart_id=? AND deleted_at IS NULL',[fixture.cart_id])).rows;
    assert.equal(orders.length,1);
    const collections=(await database.raw('SELECT pc.* FROM payment_collection pc JOIN order_payment_collection oc ON oc.payment_collection_id=pc.id WHERE oc.order_id=? AND oc.deleted_at IS NULL',[orders[0].order_id])).rows;
    assert.equal(collections.length,1);assert.equal(collections[0].id,collection.id);
    const statusFile=require('node:path').join(require('node:path').dirname(require.resolve('@medusajs/core-flows')),'order/utils/aggregate-status.js');
    assert.equal(require(statusFile).getLastPaymentStatus({currency_code:'eur',payment_collections:collections}),'captured');
    assert.deepEqual(await payment.retrievePayment(old.id,{relations:['captures','refunds']}),original);
    assert.equal(Number((await database.raw('SELECT count(*) n FROM a2_stripe_refund')).rows[0].n),1);
    const links=(await database.raw('SELECT payment_collection_id,deleted_at FROM cart_payment_collection WHERE cart_id=?',[fixture.cart_id])).rows;
    assert.equal(links.length,2);assert.ok(links.find(l=>l.payment_collection_id===old.payment_collection_id).deleted_at);
    assert.equal(links.find(l=>l.payment_collection_id===collection.id).deleted_at,null);
    console.log('PAY_COLLECTION_RETRY_ISOLATION=SUCCESS');
  }finally{
    providers.retrieveProvider=originalProvider;simulation.restore();
    for(const [key,value]of Object.entries(previous)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
  }
}
module.exports={verifyCollection};
