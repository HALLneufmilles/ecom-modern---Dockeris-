'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {guestCheckoutEnabled}=require('../medusa/apps/backend/src/modules/guest-order-access/checkout-gate.cjs');
const {waitForFirstAccess}=require('../medusa/apps/backend/src/modules/guest-order-access/first-access-wait.cjs');
const {createInternalGuestHandler}=require('../medusa/apps/backend/src/modules/guest-order-access/internal-bridge.cjs');
const {createInternalGuestClient,createInternalGuestHttpTransport}=require('../guest-internal-client.cjs');
const {createGuestStripeCheckoutPreparation}=require('../guest-checkout-prepared.cjs');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const ts=require('../medusa/node_modules/typescript');
const serverSource=readFileSync('server.js','utf8');
const ast=ts.createSourceFile('server.js',serverSource,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
function serverPart(name,method){
 for(const statement of ast.statements){
  if(!method&&ts.isVariableStatement(statement))for(const declaration of statement.declarationList.declarations){
   if(declaration.name.getText(ast)===name)return declaration.initializer.getText(ast);
  }
  if(method&&ts.isExpressionStatement(statement)&&ts.isCallExpression(statement.expression)){
   const call=statement.expression;
   if(call.expression.getText(ast)===`app.${method}`&&call.arguments[0]?.text===name)return call.arguments[1].getText(ast);
  }
 }
 assert.fail(`Missing server component: ${name}`);
}
const response=()=>({statusCode:200,status(n){this.statusCode=n;return this;},json(body){this.body=body;return this;}});

test('Express advertises guest payment only with the local gate and provider; Customer stays independent',()=>{
 for(const enabled of [false,true])for(const provider of [false,true]){
  const project=vm.runInNewContext('('+serverPart('checkoutResponse')+')',{
   guestCheckoutEnabled:()=>enabled,checkoutContact:()=>({}),process:{env:{}},
   MEDUSA_STRIPE_CHECKOUT_PROVIDER_ID:'pp_stripe-checkout_stripe-checkout',MEDUSA_STRIPE_PROVIDER_ID:'pp_stripe_stripe',
  });
  for(const checkoutMode of ['guest','customer']){
   const result=project({cart:{},shippingOptions:[],checkoutMode,paymentProviders:provider?[{id:'pp_stripe-checkout_stripe-checkout'}]:[]});
   assert.equal(result.checkoutPaymentAvailable,provider&&(checkoutMode==='customer'||enabled));
   assert.equal(result.stripeCheckoutAvailable,result.checkoutPaymentAvailable);
  }
 }
});

test('Express delegates guest Checkout with its gate intact and keeps alternate paths closed',async()=>{
 let preparations=0;
 const prepare=createGuestStripeCheckoutPreparation({
  requireCheckoutContext:async()=>({cart:{id:'cart_fixture'},guestProof:'proof',checkoutMode:'guest'}),
  guestCheckoutAllowed:()=>false,
  assertCartInventoryAvailable:()=>assert.fail('closed gate must not reach inventory'),
 });
 const context={
  normalizeCheckoutAddress:x=>x,isValidCheckoutAddress:()=>true,
  requireCheckoutContext:async()=>({checkoutMode:'guest'}),getMedusaCustomerToken:()=>null,
  prepareGuestStripeCheckout:async(...args)=>{preparations++;return prepare(...args);},
  sendCheckoutError:(res,error)=>res.status(error.status||502).json({error:error.message}),console:{error(){}},
 };
 for(const [path,host,expectedCalls] of [
  ['stripe-checkout','127.0.0.1:5000',1],['stripe-checkout','localhost:5000',1],['prepare','127.0.0.1:5000',1],['complete','127.0.0.1:5000',1],
 ]){
  const handler=vm.runInNewContext('('+serverPart(`/medusa-checkout/:cartId/${path}`,'post')+')',context),res=response();
  await handler({params:{cartId:'cart_fixture'},body:{address:{},shippingOptionId:'ship_fixture'},protocol:'http',get:()=>host},res);
  assert.equal(res.statusCode,403,path);assert.equal(res.body.error,'guest_checkout_payment_not_available');
  assert.equal(preparations,expectedCalls,path);
 }
});

test('return page makes one guest request, preserves the cart on refusal or lost response, and keeps Customer polling',async()=>{
 const source=readFileSync('public/js/checkout-return.js','utf8');
 for(const scenario of ['pending','lost','complete','customer']){
  const elements=new Map(),removed=[],redirects=[],notices=[];let requests=0;
  const context={URLSearchParams,encodeURIComponent,document:{querySelector:key=>{
   if(!elements.has(key))elements.set(key,{hidden:false});return elements.get(key);
  }},location:{search:`?cart_id=cart_fixture&session_id=cs_fixture${scenario==='customer'?'':'&guest=1'}`,replace:path=>redirects.push(path)},
  sessionStorage:{removeItem:key=>removed.push(key),setItem:(...args)=>notices.push(args)},localStorage:{removeItem:key=>removed.push(key)},
  confirmGuestCheckoutReturn:async()=>{requests++;if(scenario==='lost')throw Error('lost response');return scenario==='complete'?{id:'order_fixture'}:null;},
  fetch:async()=>{assert.equal(scenario,'customer');requests++;return {ok:true,json:async()=>({status:'complete',order:{id:'order_customer'}})};},
  };
  await vm.runInNewContext(source,context);
  assert.equal(requests,1,scenario);
  if(['pending','lost'].includes(scenario)){
   assert.equal(removed.length,0);assert.equal(redirects.length,0);assert.equal(notices.length,0);
   assert.equal(elements.get('.checkout-return-loader').hidden,true);
   assert.equal(elements.get('#checkout-return-link').hidden,false);
  }else{
   assert.equal(removed.length,2);assert.equal(notices.length,1);
   assert.deepEqual(redirects,[`/order/order_${scenario==='customer'?'customer':'fixture'}`]);
  }
 }
});

test('order page uses the verified cookie read for guests and preserves Customer ownership route',async()=>{
 const source=readFileSync('public/js/order.js','utf8');
 // Keep the real loader; replace only DOM rendering to inspect its input.
 const loader=source.slice(source.indexOf('const loadOrder ='));
 for(const scenario of ['guest','expired','unavailable','customer']){
  const calls=[],rendered=[],status={},redirects=[];
  await vm.runInNewContext(loader,{
   orderId:'order_fixture',window:{customerSessionReady:Promise.resolve({status:scenario==='customer'?'authenticated':'anonymous'})},
   document:{querySelector:()=>status},location:{replace:path=>redirects.push(path)},encodeURIComponent,
   renderOrder:order=>rendered.push(order),showOrderPlacedNotice:()=>{},
   fetch:async(url,options)=>{calls.push({url,options});if(scenario==='unavailable')throw Error('network');
    return {ok:scenario!=='expired',json:async()=>scenario==='customer'?{order:{id:'order_fixture'}}:{id:'order_fixture'}};},
  });
  assert.equal(calls.length,1);assert.equal(redirects.length,0);
  assert.equal(calls[0].url,scenario==='customer'?'/medusa-orders/order_fixture':'/guest-orders/order_fixture');
  if(scenario!=='customer')assert.equal(calls[0].options.credentials,'same-origin');
  assert.equal(rendered.length,['guest','customer'].includes(scenario)?1:0);
  if(scenario==='expired')assert.match(status.textContent,/expired/);
  if(scenario==='unavailable')assert.match(status.textContent,/temporarily unavailable/);
 }
});

test('shared new-payment switch is closed for missing/invalid values, production and other origins',()=>{
 const local={NODE_ENV:'development',MVDW_GUEST_ORDER_ORIGIN:'http://127.0.0.1:5000',MVDW_GUEST_CHECKOUT_ENABLED:'local-a2'};
 assert.equal(guestCheckoutEnabled(local),true);
 for(const env of [{},{...local,MVDW_GUEST_CHECKOUT_ENABLED:undefined},{...local,MVDW_GUEST_CHECKOUT_ENABLED:'true'},
  {...local,NODE_ENV:'production'},{...local,NODE_ENV:undefined},{...local,MVDW_GUEST_ORDER_ORIGIN:'https://shop.test'},
  {...local,MVDW_GUEST_ORDER_ORIGIN:'http://127.0.0.1:5001'}])assert.equal(guestCheckoutEnabled(env),false);
});

test('closed payment refuses before any mutation; provider/shipping/stock failures never create a payment',async()=>{
 for(const failure of ['gate','provider','shipping','stock','context']){
  let payments=0,mutations=0;
  const cart={id:'cart_fixture',region_id:'reg_fixture'};
  const prepare=createGuestStripeCheckoutPreparation({
   guestCheckoutAllowed:()=>failure!=='gate',
   requireCheckoutContext:async()=>({cart,guestProof:failure==='context'?null:'proof',checkoutMode:'guest'}),
   assertCartInventoryAvailable:async()=>{if(failure==='stock')throw Error('insufficient_inventory');},
   checkoutEmailForContext:x=>x,checkoutAddress:x=>x,
   updateMedusaCheckoutDetails:async()=>{mutations++;},
   retrieveShippingOptions:async()=>failure==='shipping'?[]:[{id:'ship_fixture'}],
   replaceMedusaCartShippingMethod:async()=>{mutations++;},retrieveMedusaCart:async()=>cart,
   retrievePaymentProviders:async()=>[],fetchMedusaStore:async()=>{payments++;},buildStripeCheckoutProjection:()=>({}),
  });
  await assert.rejects(prepare({params:{cartId:cart.id},body:{email:'fixture@example.test',shippingOptionId:'ship_fixture'}},{},{}));
  assert.equal(payments,0,failure);
  if(['gate','context','stock'].includes(failure))assert.equal(mutations,0,failure);
 }
});

test('one signed first-access request spends one quota while polling finalized proof outside waits',async()=>{
 let quota=0,checks=0,sleeps=0,time=0,checking=false;
 const secret='fixture-internal-'.repeat(4),session={token:'s'.repeat(43)};
 const handler=createInternalGuestHandler({secret,replayStore:{claim:async()=>true},
  limiter:{take:async()=>{quota++;return {allowed:true};}},exchange:async()=>null,read:async()=>null,
  firstAccess:()=>waitForFirstAccess(async()=>{
   checking=true;checks++;checking=false;return checks===4?{orderId:'order_fixture',session}:null;
  },{now:()=>time,sleep:async ms=>{assert.equal(checking,false);time+=ms;sleeps++;}}),
 });
 const client=createInternalGuestClient({secret,transport:handler});
 assert.deepEqual((await client.firstAccess('cart_fixture','cs_fixture','proof','192.0.2.1')).access,{orderId:'order_fixture',session});
 assert.equal(quota,1);assert.equal(checks,4);assert.equal(sleeps,3);
});

test('bounded wait returns no access on timeout and stops on database failures',async()=>{
 let time=0,checks=0;
 assert.equal(await waitForFirstAccess(async()=>{checks++;return null;},{now:()=>time,sleep:async ms=>{time+=ms;}}),null);
 assert.equal(time,10000);assert.equal(checks,21);
 await assert.rejects(waitForFirstAccess(async()=>{throw Error('database unavailable');},{sleep:async()=>assert.fail('must not retry errors')}));
});

test('a check still in flight at the deadline cannot release access or start another attempt',async()=>{
 let deadline,finish,checks=0;
 const context={module:{exports:{}},require,Date,
  setTimeout:callback=>{deadline=callback;return 1;},clearTimeout:()=>{},
 };
 vm.runInNewContext(readFileSync('medusa/apps/backend/src/modules/guest-order-access/first-access-wait.cjs','utf8'),context);
 const waiting=context.module.exports.waitForFirstAccess(()=>{
  checks++;return new Promise(resolve=>{finish=resolve;});
 },{sleep:()=>assert.fail('no more polling after timeout')});
 deadline();
 assert.equal(await waiting,null);
 finish({orderId:'order_fixture',session:{token:'never-delivered'}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(checks,1);
});

test('first access transport allows the server wait while other operations keep their short deadline',async()=>{
 const durations=[],original=AbortSignal.timeout;
 AbortSignal.timeout=ms=>{durations.push(ms);return original(ms);};
 try{
  const transport=createInternalGuestHttpTransport({baseUrl:'http://medusa:9000',fetchImpl:async()=>new Response('{}')});
  for(const path of ['/internal/guest/first-access','/internal/guest/read'])await transport({method:'POST',path,headers:{},body:Buffer.from('{}')});
  assert.deepEqual(durations,[30000,5000]);
 }finally{AbortSignal.timeout=original;}
});
