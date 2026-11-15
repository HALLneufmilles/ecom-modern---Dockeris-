'use strict';
const assert=require('node:assert/strict');
const Stripe=require('stripe');
const {asValue}=require('@medusajs/framework/awilix');
const {Modules,PaymentActions,PaymentWebhookEvents}=require('@medusajs/framework/utils');
const route=require('./stripe-webhook.js');
const Provider=require('./stripe-provider.js').default;

// Keys, event and address exist only in this isolated process. The real Stripe
// SDK verifies local signatures, with no Stripe API call.
async function signedConfirmation(container,row) {
  const secret='whsec_a2_fictional_only', apiKey='sk_test_a2_fictional_only';
  const stripe=new Stripe(apiKey);
  const session={
    id:'cs_test_a2_fictional',payment_status:'paid',status:'complete',
    currency:'eur',amount_total:10000,client_reference_id:row.cart_id,
    metadata:{medusa_cart_id:row.cart_id,medusa_payment_session_id:row.session_id,medusa_expected_total:'10000'},
    customer_details:{name:'Fiction',address:{line1:'1 Example Street',country:'FR',city:'Paris',postal_code:'75001'}}
  };
  const event={id:'evt_a2_fictional',object:'event',type:'checkout.session.completed',data:{object:session}};
  const raw=JSON.stringify(event);
  const signature=stripe.webhooks.generateTestHeaderString({payload:raw,secret});
  const scope=container.createScope();
  const emitted=[];
  const bus=container.resolve(Modules.EVENT_BUS);
  scope.register({[Modules.EVENT_BUS]:asValue(new Proxy(bus,{
    get(target,key) {
      if(key==='emit') return async (message,...args)=>{
        if(message.name===PaymentWebhookEvents.WebhookReceived) { emitted.push(message); return; }
        return target.emit(message,...args);
      };
      const value=Reflect.get(target,key,target);
      return typeof value==='function'?value.bind(target):value;
    }
  }))});
  const previous={api:process.env.STRIPE_API_KEY,secret:process.env.STRIPE_WEBHOOK_SECRET};
  process.env.STRIPE_API_KEY=apiKey;
  process.env.STRIPE_WEBHOOK_SECRET=secret;
  async function invoke(header) {
    const response={statusCode:200,status(n){this.statusCode=n;return this;},send(){return this;},sendStatus(n){this.statusCode=n;return this;}};
    await route.POST({scope,headers:{'stripe-signature':header},rawBody:Buffer.from(raw),body:event},response);
    return response.statusCode;
  }
  try {
    assert.equal(await invoke('invalid-signature'),400);
    assert.equal(emitted.length,0);
    assert.equal(await invoke(signature),200);
    assert.equal(emitted.length,1);
    const provider=new Provider({}, {apiKey,webhookSecret:secret});
    const parsed=await provider.getWebhookActionAndData(emitted[0].data.payload);
    assert.equal(parsed.action,PaymentActions.SUCCESSFUL);
    assert.equal(parsed.data.session_id,row.session_id);
    assert.equal(Number(parsed.data.amount),100);
    console.log('PAY01_SIGNED_WEBHOOK_AND_PROVIDER=SUCCESS');
    // processConfirmedEvent uses the laboratory's normalized confirmation.
    return {action:'successful',session_id:parsed.data.session_id,amount:Number(parsed.data.amount),currency:session.currency};
  } finally {
    if(previous.api===undefined)delete process.env.STRIPE_API_KEY;else process.env.STRIPE_API_KEY=previous.api;
    if(previous.secret===undefined)delete process.env.STRIPE_WEBHOOK_SECRET;else process.env.STRIPE_WEBHOOK_SECRET=previous.secret;
    await scope.dispose();
  }
}
module.exports={signedConfirmation};
