'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const dependency=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));
const ts=dependency('typescript');
const directory=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation');
function load(name,overrides={}) {
  const file=path.join(directory,name+'.ts'),m=new Module(file);
  m.require=id=>Object.hasOwn(overrides,id)?overrides[id]:id.startsWith('./')?load(id.slice(2),overrides):dependency(id);
  m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:8}}).outputText,file);return m.exports;
}
const utils={ContainerRegistrationKeys:{PG_CONNECTION:'database',LINK:'link'},Modules:{CART:'cart',PAYMENT:'payment'},
  MedusaError:class extends Error {static Types={CONFLICT:'conflict'};constructor(type,message){super(message);this.type=type;}}};
function fixture(options={}) {
  let active=true,created=0,inLock=false,dismissed=0;
  const history={id:'pay_old',amount:'188',currency_code:'eur',deleted_at:null,captured_at:'fiction',canceled_at:null,
    operation_state:'completed',operation_amount:'188',provider_refund_id:'ref_fiction',stripe_status:'succeeded',
    stripe_refund_id:'re_fiction',amount_minor:'18800',currency:'eur',receipt_state:'compensated',cart_id:'cart_fiction',
    payment_collection_id:'paycol_old',order_id:null,captured:'188',refunded:'188',native_refunds:1,...options.payment};
  const snapshot=JSON.stringify(history),calls=[];
  const database={raw:async(sql,args)=>{
    calls.push(sql);
    if(sql.includes('SELECT cp.payment_collection_id'))return {rows:active?[{payment_collection_id:'paycol_old'}]:[]};
    if(sql.includes('SELECT o.operation_id'))return {rows:options.noCompensation?[]:[{operation_id:'cart_compensation_pay_old'}]};
    if(sql.includes('UNION ALL'))return {rows:options.orders?[{order_id:'order_existing'}]:[]};
    if(sql.includes('SELECT p.id,p.amount'))return {rows:options.mixed?[history,{...history,id:'pay_other',operation_state:null}]:[history]};
    if(sql.includes('SELECT s.id'))return {rows:options.extraSession?[{id:'payses_other'}]:[]};
    if(sql.startsWith('SELECT cart_id'))return {rows:active?[{cart_id:'cart_fiction'}]:[]};
    assert.fail(sql);
  }};
  const container={resolve:key=>key==='database'?database:key==='link'?{dismiss:async data=>{
    assert.equal(inLock,true);assert.deepEqual(data,{cart:{cart_id:'cart_fiction'},payment:{payment_collection_id:'paycol_old'}});
    active=false;dismissed++;
  }}:assert.fail(key)};
  const native={POST:async()=>{
    assert.equal(inLock,true);
    if(options.failAfterDismiss){options.failAfterDismiss=false;throw Error('simulated stop after retirement');}
    if(!active)created++;active=true;
    // Model the native create-or-return path on subsequent requests.
    options.noCompensation=true;
  }};
  const module=load('payment-attempt',{
    '@medusajs/framework/utils':utils,
    './checkout-protection':{checkoutProtectionEnabled:()=>true},
    './cart-lock':{withCartLock:async(db,cartId,action)=>{
      assert.equal(db,database);assert.equal(cartId,'cart_fiction');
      if(inLock)throw Object.assign(Error('busy'),{code:'CART_OPERATION_IN_PROGRESS'});
      inLock=true;try{return await action();}finally{inLock=false;}
    }},
    '@medusajs/medusa/api/store/payment-collections/route':native,
    '@medusajs/medusa/api/store/payment-collections/[id]/payment-sessions/route':{POST:async()=>{assert.equal(inLock,true);created++;}}
  });
  return {module,request:{scope:container,body:{cart_id:'cart_fiction'},params:{id:'paycol_old'}},
    check:()=>{assert.equal(JSON.stringify(history),snapshot);return {created,dismissed,active};},calls};
}
test('retire only the fully compensated collection; repeat creates no additional collection',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const f=fixture();await f.module.createCartCollection(f.request,{});await f.module.createCartCollection(f.request,{});
  assert.deepEqual(f.check(),{created:1,dismissed:1,active:true});
  assert.ok(f.calls.every(sql=>sql.startsWith('SELECT')));
});
test('pending, uncertain, partial or mixed financial history cannot be retired',async()=>{
  for(const options of [
    {payment:{operation_state:'pending'}},{payment:{operation_state:'provider_confirmed'}},
    {payment:{operation_state:'needs_review'}},{payment:{receipt_state:'pending'}},
    {payment:{stripe_status:'pending'}},{payment:{stripe_refund_id:null}},
    {payment:{refunded:'187.99'}},{payment:{captured:'189'}},{payment:{operation_amount:'99'}},
    {payment:{amount_minor:'9900'}},{payment:{currency:'usd'}},{payment:{native_refunds:0}},
    {payment:{cart_id:'cart_other'}},{payment:{order_id:'order_other'}},
    {orders:true},{mixed:true},{extraSession:true}
  ]) {
    const f=fixture(options);await assert.rejects(f.module.createCartCollection(f.request,{}));
    assert.deepEqual(f.check(),{created:0,dismissed:0,active:true});
  }
});
test('a stop after link retirement resumes through native creation and never relinks old history',async()=>{
  const f=fixture({failAfterDismiss:true});await assert.rejects(f.module.createCartCollection(f.request,{}),/simulated stop/);
  assert.deepEqual(f.check(),{created:0,dismissed:1,active:false});
  await f.module.createCartCollection(f.request,{});assert.deepEqual(f.check(),{created:1,dismissed:1,active:true});
});
test('concurrent preparation cannot split the Cart twice',async()=>{
  const f=fixture(),results=await Promise.allSettled([f.module.createCartCollection(f.request,{}),f.module.createCartCollection(f.request,{})]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.code,'CART_OPERATION_IN_PROGRESS');
  assert.deepEqual(f.check(),{created:1,dismissed:1,active:true});
});
test('stale compensated collection cannot create a Session; normal PaymentIntent path delegates unchanged',async()=>{
  const old=fixture();await assert.rejects(old.module.createCartPaymentSession(old.request,{}),{code:'PAYMENT_COLLECTION_RETIRED'});
  assert.equal(old.check().created,0);
  const clean=fixture({noCompensation:true});await clean.module.createCartPaymentSession(clean.request,{});assert.equal(clean.check().created,1);
});

test('historical signed notification is acknowledged read-only, without associating a later Cart Order',async()=>{
  const references={medusa_cart_id:'cart_fiction',medusa_payment_collection_id:'paycol_old',medusa_payment_session_id:'payses_fiction',medusa_expected_total:'18800',mvdw_project:'MVDW',mvdw_stripe_environment:'test'};
  const signed={id:'cs_fiction',livemode:false,created:1,status:'complete',payment_status:'paid',mode:'payment',amount_total:18800,currency:'eur',
    payment_intent:'pi_fiction',client_reference_id:'cart_fiction',metadata:references};
  const receipt={stripe_account_id:'acct_fiction',cart_id:'cart_fiction',payment_collection_id:'paycol_old',payment_session_id:'payses_fiction',
    amount_minor:'18800',currency:'eur',payment_intent_id:'pi_fiction',currency_code:'eur',refund_currency:'eur',refund_minor:'18800',payment_amount:'188',refunded:'188'};
  const database={raw:async sql=>{assert.ok(sql.startsWith('SELECT'));assert.ok(sql.includes('cp.deleted_at IS NOT NULL'));return {rows:[receipt]};}};
  const stripe={accounts:{retrieve:async()=>({id:'acct_fiction'})},checkout:{sessions:{retrieve:async()=>signed}},
    paymentIntents:{retrieve:async()=>({id:'pi_fiction',livemode:false,status:'succeeded',amount:18800,amount_received:18800,currency:'eur',latest_charge:'ch_fiction',metadata:references})},
    charges:{retrieve:async()=>({id:'ch_fiction',livemode:false,status:'succeeded',paid:true,captured:true,amount:18800,amount_captured:18800,amount_refunded:18800,refunded:true,currency:'eur',payment_intent:'pi_fiction'})}};
  const module=load('compensated-event');
  assert.equal(await module.acknowledgeRetiredCompensation(database,stripe,'cs_fiction',signed),true);
  for(const change of [{amount_total:9900},{metadata:{...references,medusa_payment_collection_id:'paycol_new'}},{livemode:true}])
    assert.equal(await module.acknowledgeRetiredCompensation(database,stripe,'cs_fiction',{...signed,...change}),false);
  receipt.refunded='187';assert.equal(await module.acknowledgeRetiredCompensation(database,stripe,'cs_fiction',signed),false);
  assert.equal(await module.acknowledgeRetiredCompensation(database,stripe,'cs_fiction',undefined),false);
});

test('native compensation cannot recreate a Session in a completed or unresolved attempt',async()=>{
  let created=0;
  for(const state of ['pending','provider_confirmed','needs_review','completed']){
    let proxy;
    const database={raw:async sql=>({rows:sql.includes('SELECT p.id')?[{id:'pay_fiction'}]:[{state}]})};
    const payment={createPaymentSession:async()=>{created++;}};
    const scoped={register:values=>{proxy=values.payment;},dispose:async()=>{}};
    const module=load('complete-cart',{
      '@medusajs/framework/awilix':{asValue:value=>value},'@medusajs/framework/utils':utils,
      './cart-lock':{withCartLock:async(db,id,action)=>action()},
      './cart-compensation':{compensationOperationId:()=>'',CartCompensation:class {async assertPaymentReusable(){}}},
      '@medusajs/medusa/core-flows':{completeCartWorkflow:()=>({run:()=>proxy.createPaymentSession('paycol_old',{})})}
    });
    await assert.rejects(module.completeCartWithCompensation({resolve:()=>payment,createScope:()=>scoped},database,'cart_fiction','pay_fiction'),
      {code:state==='completed'?'PAYMENT_COLLECTION_RETIRED':'PAYMENT_COMPENSATION_PENDING'});
  }
  assert.equal(created,0);
});

test('collection-only launcher mode requires the isolated restore and refuses mixed modes',()=>{
  const {options}=require('./schema-copy.cjs');
  const args=['restore','--context','desktop-linux','--engine','fiction',
    '--approved-archive','a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2',
    '--approved-sql','b'.repeat(64),'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
  const scoped=[...args,'--capture','medusa-isolated','--collection-only','true'];
  assert.equal(options(scoped)['collection-only'],'true');
  assert.throws(()=>options([...args,'--collection-only','true']));
  assert.throws(()=>options([...scoped,'--recovery-only','true']));
  assert.throws(()=>options([...scoped,'--compensation-only','true']));
});
