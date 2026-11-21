'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createGuestStripeCheckoutPreparation}=require('../guest-checkout-prepared.cjs');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
test('prepared guest Checkout preserves proof/stock/shipping and correlates session with cart and collection',async()=>{
 const calls=[],cart={id:'cart_fixture',region_id:'reg_fixture'};
 const prepare=createGuestStripeCheckoutPreparation({
  requireCheckoutContext:async()=>({cart,guestProof:'fictional-proof',checkoutMode:'guest'}),
  guestCheckoutAllowed:()=>true,
  retrievePaymentProviders:async()=>[{id:'pp_stripe-checkout_stripe-checkout'}],
  updateMedusaCheckoutDetails:async(...args)=>calls.push(['details',...args]),
  retrieveShippingOptions:async()=>[{id:'ship_fixture',name:'Shipping'}],
  replaceMedusaCartShippingMethod:async(...args)=>calls.push(['shipping',...args]),
  retrieveMedusaCart:async()=>cart,assertCartInventoryAvailable:async(...args)=>calls.push(['stock',...args]),
  buildStripeCheckoutProjection:()=>({expected_total:10}),checkoutEmailForContext:x=>x,checkoutAddress:x=>x,
  stripeCheckoutUrl:(path,req)=>new URL(path,req.origin).href,
  fetchMedusaStore:async(path,options)=>{
   calls.push(['http',path,options]);
   return path==='/store/payment-collections'?{payment_collection:{id:'paycol_fixture'}}:
    {payment_collection:{payment_sessions:[{provider_id:'pp_stripe-checkout_stripe-checkout',data:{checkout_url:'https://checkout.stripe.test/fictional'}}]}};
  },
 });
 const result=await prepare({params:{cartId:cart.id},origin:'http://localhost:5000',body:{email:'fiction@example.test',shippingOptionId:'ship_fixture'}},{},{country:'fr'});
 assert.equal(result.cart.id,cart.id);assert.equal(calls.filter(x=>x[0]==='stock').length,2);
 const http=calls.filter(x=>x[0]==='http');assert.ok(http.every(x=>x[2].guestProof==='fictional-proof'&&!x[2].token));
 const data=http[1][2].body.data;assert.equal(data.cart_id,cart.id);assert.equal(data.payment_collection_id,'paycol_fixture');
 assert.match(data.success_url,/^http:\/\/localhost:5000\/stripe-checkout\/return\?guest=1/);
 assert.ok(!data.success_url.includes('fictional-proof'));
});
test('prepared payment refuses Customer context before making any mutation',async()=>{
 const prepare=createGuestStripeCheckoutPreparation({requireCheckoutContext:async()=>({checkoutMode:'customer',cart:{id:'cart_fixture'},token:'customer'})});
 await assert.rejects(prepare({params:{cartId:'cart_fixture'}},{},{}),/GUEST_CHECKOUT_CONTEXT_INVALID/);
});
test('prepared browser return uses only server confirmation and reads the limited cookie-based view',async()=>{
 const context={AbortSignal};vm.runInNewContext(readFileSync('public/js/guest-checkout-return.js','utf8'),context);
 const requests=[];
 const view=await context.confirmGuestCheckoutReturn({cartId:'cart_fixture',stripeSessionId:'cs_fixture',fetchImpl:async(url,options)=>{
  requests.push([url,options]);return new Response(JSON.stringify(requests.length===1?{orderId:'order_fixture'}:{id:'order_fixture',total:10}));
 }});
 assert.equal(view.id,'order_fixture');assert.equal(requests[0][1].method,'POST');
 assert.equal(requests[1][0],'/guest-orders/order_fixture');assert.ok(!JSON.stringify(requests).includes('token'));
 assert.equal(await context.confirmGuestCheckoutReturn({fetchImpl:async()=>new Response('{}',{status:401})}),null);
});

test('browser return refuses a view that does not match the server-confirmed Order',async()=>{
 const context={AbortSignal};vm.runInNewContext(readFileSync('public/js/guest-checkout-return.js','utf8'),context);
 let calls=0;
 assert.equal(await context.confirmGuestCheckoutReturn({fetchImpl:async()=>new Response(JSON.stringify(
  ++calls===1?{orderId:'order_fixture'}:{id:'order_other'}
 ))}),null);
 assert.equal(calls,2);
});
