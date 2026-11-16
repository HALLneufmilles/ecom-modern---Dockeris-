'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const Stripe=require('stripe');
const Provider=require('./stripe-provider.js').default;
const {POST,mapStripeBillingAddress}=require('./stripe-webhook.js');
const {recoverCheckoutReceipts}=require('./modules/stripe-reconciliation/checkout-recovery.js');
const {rejectNativeCheckoutWebhook,rejectUnprotectedCartCompletion,guardAdminCheckoutRefund}=require('./modules/stripe-reconciliation/checkout-entry-guards.js');

const providerId='pp_stripe-checkout_stripe-checkout';
const secret='whsec_a2_fictional_only';

function response() {
  return {statusCode:200,status(n){this.statusCode=n;return this;},send(){return this;},
    sendStatus(n){this.statusCode=n;return this;},json(){return this;}};
}

async function installSimulatedStripe(database,loseRefundResponse) {
  const client=new Stripe('sk_test_a2_fictional_only');
  const restores=[];
  function replace(object,key,value) {
    const target=Object.getPrototypeOf(object);
    const original=target[key];
    target[key]=value;
    restores.push(()=>{target[key]=original;});
  }
  async function session(id) {
    const row=(await database.raw('SELECT payload FROM a2_stripe_session WHERE id=?',[id])).rows[0];
    assert.ok(row,'Simulated Session missing');
    return row.payload;
  }
  replace(client.accounts,'retrieve',async()=>({id:'acct_A2fiction'}));
  replace(client.checkout.sessions,'create',async params=>{
    const id='cs_'+crypto.randomBytes(8).toString('hex');
    const payload={id,object:'checkout.session',created:1,livemode:false,mode:'payment',
      status:'open',payment_status:'unpaid',currency:'eur',amount_total:Number(params.metadata.medusa_expected_total),
      payment_intent:'pi_'+id.slice(3),metadata:params.metadata,client_reference_id:params.client_reference_id,
      url:'https://example.invalid/fiction',customer_details:{name:'Fiction',
        address:{line1:'1 Example Street',country:'FR',city:'Paris',postal_code:'75001'}}};
    await database.raw('INSERT INTO a2_stripe_session(id,payload) VALUES (?,?::jsonb)',[id,JSON.stringify(payload)]);
    return payload;
  });
  replace(client.checkout.sessions,'retrieve',session);
  replace(client.paymentIntents,'retrieve',async id=>{
    const row=(await database.raw("SELECT payload FROM a2_stripe_session WHERE payload->>'payment_intent'=?",[id])).rows[0];
    assert.ok(row);
    return {id,livemode:false,status:'succeeded',amount:row.payload.amount_total,amount_received:row.payload.amount_total,
      currency:'eur',latest_charge:'ch_'+id.slice(3),metadata:row.payload.metadata};
  });
  replace(client.charges,'retrieve',async id=>{
    const intent='pi_'+id.slice(3);
    const row=(await database.raw("SELECT payload FROM a2_stripe_session WHERE payload->>'payment_intent'=?",[intent])).rows[0];
    assert.ok(row);
    const refunded=Number((await database.raw("SELECT COALESCE(sum(amount),0) n FROM a2_stripe_refund WHERE payment_intent=?",[intent])).rows[0].n);
    return {id,livemode:false,status:'succeeded',paid:true,captured:true,amount:row.payload.amount_total,
      amount_captured:row.payload.amount_total,amount_refunded:refunded,refunded:refunded===row.payload.amount_total,
      currency:'eur',payment_intent:intent};
  });
  replace(client.refunds,'create',async(params,options)=>{
    assert.match(options.idempotencyKey,/^a2_refund_[a-f0-9]{64}$/);
    const id='re_'+crypto.createHash('sha256').update(options.idempotencyKey).digest('hex').slice(0,20);
    await database.raw(
      'INSERT INTO a2_stripe_refund(id,provider_key,payment_intent,amount) VALUES (?,?,?,?) ON CONFLICT (provider_key) DO NOTHING',
      [id,options.idempotencyKey,params.payment_intent,params.amount]
    );
    if(loseRefundResponse) throw Object.assign(Error('Simulated response lost after Stripe effect'),{code:'A2_RESPONSE_LOST'});
    return {id,payment_intent:params.payment_intent,amount:params.amount,currency:'eur',status:'succeeded'};
  });
  replace(client.refunds,'retrieve',async id=>{
    const row=(await database.raw('SELECT * FROM a2_stripe_refund WHERE id=?',[id])).rows[0];
    assert.ok(row);
    return {id,payment_intent:row.payment_intent,amount:Number(row.amount),currency:'eur',status:'succeeded'};
  });
  return {client,session,restore(){for(const restore of restores.reverse())restore();}};
}

async function createFixture(container,database,phase,guest=false,paid=true) {
  const channel=await container.resolve('sales_channel').createSalesChannels({name:'A2 operational '+phase});
  const customer=await container.resolve('customer').createCustomers({email:phase+'@example.invalid'});
  const product=await container.resolve('product').createProducts({title:'A2 fiction',handle:'a2-operational-'+phase,status:'published',
    options:[{title:'Size',values:['One']}],
    variants:[{title:'One',manage_inventory:false,options:{Size:'One'}}]});
  await container.resolve('link').create({product:{product_id:product.id},sales_channel:{sales_channel_id:channel.id}});
  // Deliberately reuse a Customer email: it must not grant their identity.
  const cart=await container.resolve('cart').createCarts({customer_id:guest?null:customer.id,currency_code:'eur',
    sales_channel_id:channel.id,email:customer.email,
    items:[{title:'Fiction',variant_id:product.variants[0].id,quantity:1,unit_price:100,requires_shipping:false}]});
  const collection=await container.resolve('payment').createPaymentCollections({currency_code:'eur',amount:100});
  await container.resolve('link').create({cart:{cart_id:cart.id},payment:{payment_collection_id:collection.id}});
  const paymentSession=await container.resolve('payment').createPaymentSession(collection.id,{
    provider_id:providerId,amount:100,currency_code:'eur',
    data:{cart_id:cart.id,payment_collection_id:collection.id,expected_total:100,currency_code:'eur',
      line_items:[{name:'Fiction',quantity:1,unit_amount:100}],
      success_url:'https://example.invalid/success',cancel_url:'https://example.invalid/cancel'}
  });
  const cs=paymentSession.data.id;
  if(paid) await database.raw("UPDATE a2_stripe_session SET payload=payload || ?::jsonb WHERE id=?",
    [JSON.stringify({status:'complete',payment_status:'paid'}),cs]);
  await database.raw('INSERT INTO a2_operational_fixture(phase,cart_id,session_id,stripe_session_id) VALUES (?,?,?,?)',
    [phase,cart.id,paymentSession.id,cs]);
  return {cart_id:cart.id,session_id:paymentSession.id,stripe_session_id:cs};
}

async function verifyOperationalCheckout(container,database,phase,diagnostic=false,guest=false,guestAccess=false,guestView=false,guestStock=false,guestExchange=false,pepper=null) {
  const observers=[];
  let fixture;
  const trace=(stage,details={})=>{if(diagnostic)console.log('A2_COMP_DIAG='+JSON.stringify({stage,...details}));};
  const safe=error=>require('./runtime.cjs').safeFailureMessage(error);
  function observe(object,key,inspect) {
    const original=object[key];
    object[key]=async function(...args) {
      inspect(...args);
      try{return await original.apply(this,args);}
      catch(error){trace(key+'-error',{message:safe(error)});throw error;}
    };
    observers.push(()=>{object[key]=original;});
  }
  const originalEnvironment={};
  for(const key of ['MVDW_PAY_PROTECTION_ENABLED','STRIPE_API_KEY','STRIPE_WEBHOOK_SECRET','STRIPE_CHECKOUT_ENVIRONMENT'])
    originalEnvironment[key]=process.env[key];
  Object.assign(process.env,{MVDW_PAY_PROTECTION_ENABLED:'true',STRIPE_API_KEY:'sk_test_a2_fictional_only',
    STRIPE_WEBHOOK_SECRET:secret,STRIPE_CHECKOUT_ENVIRONMENT:'test'});
  const simulation=await installSimulatedStripe(database,phase==='fail');
  const payment=container.resolve('payment'),providers=payment.paymentProviderService_;
  const originalProvider=providers.retrieveProvider;
  const provider=new Provider({}, {apiKey:'sk_test_a2_fictional_only',webhookSecret:secret,environment:'test'});
  providers.retrieveProvider=function(id){return id===providerId?provider:originalProvider.call(this,id);};
  if(diagnostic) {
    const logger=container.resolve('logger'),originalError=logger.error;
    logger.error=function(message,...args){trace('native-error',{message:safe(Error(String(message)))});return originalError.call(this,message,...args);};
    observers.push(()=>{logger.error=originalError;});
    observe(container.resolve('query'),'graph',request=>{
      if(request.entity==='payment_session' && request.fields?.includes('payment.captured_at'))trace('native-compensation-query');
    });
    observe(payment,'refundPayment',()=>trace('native-refund-call'));
    observe(provider,'refundPayment',input=>{
      const amount=input.amount;
      // Only the fictional decimal amount, never provider data or credentials.
      trace('provider-refund-call',{amountType:typeof amount,
        rawValue:typeof amount?.value==='string' && /^-?[0-9.]+(?:e[+-]?[0-9]+)?$/i.test(amount.value)?amount.value:null,
        precision:Number.isInteger(amount?.precision)?amount.precision:null});
    });
    observe(Object.getPrototypeOf(simulation.client.refunds),'create',()=>trace('stripe-simulated-refund-call'));
  }
  try {
    fixture=phase==='resume'
      ? (await database.raw("SELECT * FROM a2_operational_fixture WHERE phase='fail'")).rows[0]
      : await createFixture(container,database,phase,guest);
    assert.ok(fixture);
    const signed=await simulation.session(fixture.stripe_session_id);
    const event={id:'evt_a2_operational_'+phase,object:'event',type:'checkout.session.completed',livemode:false,data:{object:signed}};
    const raw=JSON.stringify(event);
    const signature=simulation.client.webhooks.generateTestHeaderString({payload:raw,secret});
    async function invoke(header=signature) {
      const res=response();
      await POST({scope:container,headers:{'stripe-signature':header},rawBody:Buffer.from(raw),body:event},res);
      return res.statusCode;
    }
    if(guestStock) {
      assert.equal(guest,true);
      const stockTest=require('./pay-guest-stock.cjs');
      const stock=await stockTest.prepareGuestStock(container,database,fixture,2);
      const available=await stockTest.checkAvailability(container,stock.cart);
      assert.equal(available.sufficient,true);assert.equal(available.lines[0].available_quantity,2);
      assert.equal(await invoke(),200);
      await stockTest.verifyReservation(container,database,fixture,stock);
      const empty=await createFixture(container,database,'stock-empty',true,false);
      const emptyStock=await stockTest.prepareGuestStock(container,database,empty,0);
      const unavailable=await stockTest.checkAvailability(container,emptyStock.cart);
      assert.equal(unavailable.sufficient,false);assert.equal(unavailable.lines[0].reason,'insufficient_inventory');
      const guardSource=require('fs').readFileSync('/lab/app/stock-entry-guard.txt','utf8');
      const guard=require('node:vm').runInNewContext('('+guardSource+')',{retrieveCartInventory:()=>unavailable});
      await assert.rejects(guard(emptyStock.cart,null,'fictional-cart-proof'),{status:409});
      assert.equal(Number((await database.raw('SELECT count(*) n FROM payment WHERE payment_session_id=? AND captured_at IS NOT NULL',[empty.session_id])).rows[0].n),0);
      assert.equal(Number((await database.raw('SELECT count(*) n FROM order_cart WHERE cart_id=? AND deleted_at IS NULL',[empty.cart_id])).rows[0].n),0);
      assert.equal((await simulation.session(empty.stripe_session_id)).payment_status,'unpaid');
      console.log('PAY_GUEST_STOCK_AND_RESERVATION=SUCCESS');return;
    }
    if(guestAccess) {
      assert.equal(guest,true);
      assert.equal(await invoke(),200);
      if(guestExchange) await require('./pay-guest-exchange.cjs').verifyGuestExchange(container,database,fixture.cart_id,pepper);
      else if(guestView) await require('./pay-guest-view.cjs').verifyGuestView(container,database,fixture.cart_id);
      else await require('./pay-guest-access.cjs').verifyGuestAccess(database,fixture.cart_id);
      return;
    }
    assert.equal(await invoke('invalid-signature'),400);
    await assert.rejects(provider.getWebhookActionAndData({}),{code:'PAY_PROTECTED_ENTRY_REQUIRED'});
    const blocked=response();
    let nativeCalled=false;
    rejectNativeCheckoutWebhook({params:{provider:'stripe-checkout_stripe-checkout'}},blocked,()=>{nativeCalled=true;});
    assert.equal(blocked.statusCode,409,'Native Checkout webhook must remain blocked');assert.equal(nativeCalled,false);
    const store=response();
    await rejectUnprotectedCartCompletion({scope:container,params:{id:fixture.cart_id}},store,()=>{nativeCalled=true;});
    assert.equal(store.statusCode,409,'Direct Store completion must remain blocked after interruption');assert.equal(nativeCalled,false);
    if(phase==='success') {
      const statuses=await Promise.all([invoke(),invoke()]);
      assert.ok(statuses.includes(200));
      assert.ok(statuses.every(status=>[200,500].includes(status)));
      assert.equal(await invoke(),200);
      assert.equal(Number((await database.raw('SELECT count(*) n FROM order_cart WHERE cart_id=? AND deleted_at IS NULL',[fixture.cart_id])).rows[0].n),1);
      assert.equal(Number((await database.raw('SELECT count(*) n FROM payment WHERE payment_session_id=? AND captured_at IS NOT NULL AND deleted_at IS NULL',[fixture.session_id])).rows[0].n),1);
      assert.equal((await database.raw('SELECT state FROM reconciliation_checkout_receipt WHERE stripe_session_id=?',[fixture.stripe_session_id])).rows[0].state,'completed');
      if(guest) {
        const orders=(await database.raw('SELECT o.customer_id FROM public."order" o JOIN order_cart oc ON oc.order_id=o.id WHERE oc.cart_id=? AND oc.deleted_at IS NULL',[fixture.cart_id])).rows;
        assert.deepEqual(orders,[{customer_id:null}],'Guest email must not acquire a Customer identity');
      }
      console.log('PAY_CHECKOUT_OPERATIONAL_SUCCESS=SUCCESS');
    } else if(phase==='fail') {
      assert.equal(await invoke(),500);
      const receipt=(await database.raw('SELECT state,last_code FROM reconciliation_checkout_receipt WHERE stripe_session_id=?',[fixture.stripe_session_id])).rows[0];
      assert.ok(receipt);assert.equal(receipt.state,'pending');
      const operations=(await database.raw(
        'SELECT o.state,o.attempts FROM reconciliation_refund_operation o JOIN payment p ON p.id=o.payment_id WHERE p.payment_session_id=?',
        [fixture.session_id]
      )).rows;
      assert.equal(Number((await database.raw('SELECT count(*) n FROM a2_stripe_refund')).rows[0].n),1,
        'Missing simulated refund; receipt code='+receipt.last_code+'; operations='+JSON.stringify(operations));
      console.log('PAY_CHECKOUT_OPERATIONAL_FAILURE_PERSISTED=SUCCESS');
    } else {
      const results=await recoverCheckoutReceipts(container,simulation.client,mapStripeBillingAddress);
      assert.ok(results.some(r=>r.sessionId===fixture.stripe_session_id && r.ok));
      const receipt=(await database.raw('SELECT state FROM reconciliation_checkout_receipt WHERE stripe_session_id=?',[fixture.stripe_session_id])).rows[0];
      assert.equal(receipt.state,'compensated');
      const payments=await payment.listPayments({payment_session_id:fixture.session_id},{relations:['refunds']});
      assert.equal(payments.length,1);assert.equal(payments[0].refunds.length,1);
      const proof=(await database.raw(
        `SELECT o.state,e.stripe_status FROM reconciliation_refund_operation o
         JOIN reconciliation_stripe_refund e ON e.operation_id=o.operation_id
         JOIN a2_stripe_refund s ON s.id=e.stripe_refund_id AND s.provider_key=o.provider_key
         WHERE o.payment_id=? AND o.operation_id='cart_compensation_' || o.payment_id`,
        [payments[0].id]
      )).rows;
      assert.deepEqual(proof,[{state:'completed',stripe_status:'succeeded'}]);
      const repeated=await recoverCheckoutReceipts(container,simulation.client,mapStripeBillingAddress);
      assert.equal(repeated.some(r=>r.sessionId===fixture.stripe_session_id),false);
      await assert.rejects(guardAdminCheckoutRefund(database,payment,{payment_id:payments[0].id}),{code:'PAYMENT_COMPENSATED'});
      assert.equal(await invoke(),200);
      assert.equal(Number((await database.raw('SELECT count(*) n FROM order_cart WHERE cart_id=? AND deleted_at IS NULL',[fixture.cart_id])).rows[0].n),0);
      assert.equal(Number((await database.raw('SELECT count(*) n FROM a2_stripe_refund')).rows[0].n),1);
      console.log('PAY_CHECKOUT_OPERATIONAL_RECOVERY=SUCCESS');
    }
  } finally {
    if(diagnostic && fixture) {
      try {
        const receipt=(await database.raw('SELECT state,last_code,attempts FROM reconciliation_checkout_receipt WHERE stripe_session_id=?',[fixture.stripe_session_id])).rows;
        const operations=(await database.raw('SELECT o.state,o.attempts FROM reconciliation_refund_operation o JOIN payment p ON p.id=o.payment_id WHERE p.payment_session_id=?',[fixture.session_id])).rows;
        const evidence=(await database.raw('SELECT e.stripe_status,(e.stripe_refund_id IS NOT NULL) AS has_reference FROM reconciliation_stripe_refund e JOIN reconciliation_refund_operation o ON o.operation_id=e.operation_id JOIN payment p ON p.id=o.payment_id WHERE p.payment_session_id=?',[fixture.session_id])).rows;
        const payments=(await database.raw('SELECT (captured_at IS NOT NULL) AS captured FROM payment WHERE payment_session_id=? AND deleted_at IS NULL',[fixture.session_id])).rows;
        const sessions=(await database.raw('SELECT (deleted_at IS NOT NULL) AS deleted FROM payment_session WHERE id=?',[fixture.session_id])).rows;
        trace('persisted',{receipt,operations,evidence,payments,sessions});
      } catch(error) {trace('snapshot-error',{message:safe(error)});}
    }
    for(const restore of observers.reverse())restore();
    providers.retrieveProvider=originalProvider;simulation.restore();
    for(const [key,value]of Object.entries(originalEnvironment)) {
      if(value===undefined)delete process.env[key];else process.env[key]=value;
    }
  }
}
module.exports={verifyOperationalCheckout,installSimulatedStripe,createFixture};
