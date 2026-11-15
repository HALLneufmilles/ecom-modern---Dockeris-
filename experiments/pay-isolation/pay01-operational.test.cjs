'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const dependency=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));

function loadScenario() {
  const file=path.join(__dirname,'pay01-operational.cjs');
  const scenario=new Module(file);
  // Other Linux-staged modules are unused by this external-boundary probe.
  scenario.require=id=>id.startsWith('./')?{}:dependency(id);
  scenario._compile(fs.readFileSync(file,'utf8'),file);
  return scenario.exports;
}
test('the simulated Stripe account passes the actual production reader',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const scenario=loadScenario();
  const readerFile=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/stripe-reader.ts');
  const reader=new Module(readerFile);
  reader.require=dependency;
  reader._compile(dependency('@swc/core').transformSync(fs.readFileSync(readerFile,'utf8'),{
    jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}
  }).code,readerFile);
  const simulation=await scenario.installSimulatedStripe({
    raw:()=>assert.fail('No database needed for account validation')
  },false);
  try {
    const result=await new reader.exports.StripeReader(simulation.client).account();
    assert.deepEqual(result,{ok:true,value:'acct_A2fiction'});
    const old=await new reader.exports.StripeReader({accounts:{retrieve:async()=>({id:'acct_a2_fiction'})}}).account();
    assert.deepEqual(old,{ok:false,reason:'invalid_response'});
  } finally {simulation.restore();}
});

test('success and failure fixtures use distinct product handles',async()=>{
  const handles=new Set();
  const services={
    sales_channel:{createSalesChannels:async()=>({id:'sc_fiction'})},
    customer:{createCustomers:async input=>({id:'cus_fiction',...input})},
    product:{createProducts:async input=>{
      assert.ok(input.handle);
      assert.equal(handles.has(input.handle),false);
      handles.add(input.handle);
      return {id:'prod_fiction',variants:[{id:'variant_fiction'}]};
    }},
    link:{create:async()=>{}},
    cart:{createCarts:async()=>({id:'cart_fiction'})},
    payment:{
      createPaymentCollections:async()=>({id:'paycol_fiction'}),
      createPaymentSession:async()=>({id:'payses_fiction',data:{id:'cs_fiction'}})
    }
  };
  const scenario=loadScenario();
  const container={resolve:key=>{assert.ok(services[key]);return services[key];}};
  const database={raw:async()=>({rows:[]})};
  await scenario.createFixture(container,database,'success');
  await scenario.createFixture(container,database,'fail');
  assert.deepEqual([...handles],['a2-operational-success','a2-operational-fail']);
});

// Execute the installed Medusa callbacks, without starting Medusa, PostgreSQL,
// Docker or Stripe. Only graph results and the downstream workflow are simulated.
function nativeStep(relative, overrides) {
  const file=path.resolve(__dirname,'../../medusa/node_modules/@medusajs/core-flows/dist',relative);
  const loaded=new Module(file);
  loaded.require=id=>{
    if(id==='@medusajs/framework/workflows-sdk') return {
      createStep:(id,invoke,compensate)=>({invoke,compensate}),
      StepResponse:class {constructor(value){this.value=value;}}
    };
    if(Object.hasOwn(overrides,id))return overrides[id];
    return dependency(id);
  };
  loaded._compile(fs.readFileSync(file,'utf8'),file);
  return loaded.exports;
}

test('native compensation branches: missing session, uncaptured payment and existing Order skip refund',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  let refunds=0;
  const step=nativeStep('cart/steps/compensate-payment-if-needed.js',{
    '../workflows/refund-payment-recreate-payment-session':{
      refundPaymentAndRecreatePaymentSessionWorkflow:()=>({run:async()=>{refunds++;}})
    }
  }).compensatePaymentIfNeededStep;
  for(const variant of ['missing','uncaptured','ordered','captured']) {
    const query={graph:async({entity})=>({data:entity==='payment_session'
      ? variant==='missing'?[]:[{id:'payses_fiction',payment_collection_id:'paycol_fiction',
          amount:100,raw_amount:{value:'100',precision:20},provider_id:'pp_fiction',data:{},
          payment:{id:'pay_fiction',captured_at:variant==='uncaptured'?null:'2026-01-01'}}]
      : entity==='cart_payment_collection'?[{cart_id:'cart_fiction'}]
      : variant==='ordered'?[{order_id:'order_fiction'}]:[]})};
    const services={query,logger:{warn(){},error(){assert.fail('Unexpected compensation error');}}};
    await step.compensate('payses_fiction',{container:{resolve:key=>services[key]}});
    assert.equal(refunds,variant==='captured'?1:0,variant);
  }
});

test('native refund step absorbs a refund rejection and returns no successful payment',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const errors=[];let calls=0;
  const step=nativeStep('payment/steps/refund-payments.js',{}).refundPaymentsStep;
  const services={logger:{error:value=>errors.push(value)},payment:{refundPayment:async()=>{
    calls++;throw Object.assign(Error('FICTITIOUS_PRE_PROVIDER_FAILURE'),{code:'A2_PROBE'});
  }}};
  const result=await step.invoke([{payment_id:'pay_fiction',amount:100}],{container:{resolve:key=>services[key]}});
  assert.equal(calls,1);
  assert.deepEqual(result.value,[]);
  assert.equal(errors.length,1);
  assert.match(errors[0],/FICTITIOUS_PRE_PROVIDER_FAILURE/);
});

test('native compensation absorbs downstream workflow failure in its logger',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const errors=[];let calls=0;
  const step=nativeStep('cart/steps/compensate-payment-if-needed.js',{
    '../workflows/refund-payment-recreate-payment-session':{
      refundPaymentAndRecreatePaymentSessionWorkflow:()=>({run:async()=>{
        calls++;throw Error('FICTITIOUS_WORKFLOW_FAILURE');
      }})
    }
  }).compensatePaymentIfNeededStep;
  const services={logger:{error:value=>errors.push(value)},query:{graph:async({entity})=>({
    data:entity==='payment_session'?[{id:'payses_fiction',payment_collection_id:'paycol_fiction',
      amount:100,payment:{id:'pay_fiction',captured_at:'2026-01-01'}}]:[]
  })}};
  await step.compensate('payses_fiction',{container:{resolve:key=>services[key]}});
  assert.equal(calls,1);assert.equal(errors.length,1);
  assert.match(errors[0],/FICTITIOUS_WORKFLOW_FAILURE/);
});
