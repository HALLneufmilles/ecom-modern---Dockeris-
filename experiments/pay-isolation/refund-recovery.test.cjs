'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const Module=require('node:module');
const backendRequire=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));
const ts=backendRequire('typescript');
const filename=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/refund-recovery.ts');
const compiled=new Module(filename,module);
compiled.filename=filename;
compiled.paths=module.paths;
compiled._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText,filename);
const {RefundRecovery,currentRefundOperation}=compiled.exports;
const compensationFile=path.resolve(path.dirname(filename),'cart-compensation.ts');
const lockFile=path.resolve(path.dirname(filename),'cart-lock.ts');
const lockModule=new Module(lockFile,module);
lockModule._compile(ts.transpileModule(fs.readFileSync(lockFile,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText,lockFile);
const compensationModule=new Module(compensationFile,module);
compensationModule.require=name=>name==='./refund-recovery'?compiled.exports:name==='./cart-lock'?lockModule.exports:require(name);
compensationModule._compile(ts.transpileModule(fs.readFileSync(compensationFile,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText,compensationFile);
const {CartCompensation,compensationOperationId}=compensationModule.exports;

test('completion retains the captured payment session while compensation is unresolved',async()=>{
  const file=path.resolve(path.dirname(filename),'complete-cart.ts');
  let operation;
  let deletes=0;
  const native={retrievePayment:async()=>({payment_session_id:'payses_fiction'}),
    deletePaymentSession:async()=>{deletes++;}};
  const database={raw:async sql=>({rows:sql.includes('JOIN cart_payment_collection')
    ?[{id:'pay_fiction'}]:operation?[{state:operation}]:[]})};
  const loaded=new Module(file,module);
  loaded.require=name=>({
    '@medusajs/framework/awilix':{asValue:value=>value},
    '@medusajs/framework/utils':{Modules:{PAYMENT:'payment'}},
    './cart-compensation':compensationModule.exports,
    './cart-lock':{withCartLock:async(_db,_cart,action)=>action()},
    '@medusajs/medusa/core-flows':{completeCartWorkflow:scope=>({run:async()=>{
      // Native compensation catches the refund error before launching session
      // replacement. Reproduce the resulting persistent state at that boundary.
      operation='pending';
      for(const state of ['pending','provider_confirmed','needs_review']) {
        operation=state;
        await assert.rejects(scope.payment.deletePaymentSession('payses_fiction'),{code:'PAYMENT_COMPENSATION_PENDING'});
      }
      assert.equal(deletes,0);
      await scope.payment.deletePaymentSession('payses_other');
      assert.equal(deletes,1);
      operation='completed';
      await scope.payment.deletePaymentSession('payses_fiction');
      assert.equal(deletes,2);
      return {result:{id:'order_fiction'}};
    }})}
  })[name] || require(name);
  loaded._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText,file);
  const scope={payment:null,register(values){this.payment=values.payment;},dispose:async()=>{}};
  await loaded.exports.completeCartWithCompensation({resolve:()=>native,createScope:()=>scope},database,'cart_fiction','pay_fiction');
});
test('a cart lock is reentrant only for the same database and cart',async()=>{
  let transactions=0;
  const database={transaction:async callback=>{transactions++;return callback({raw:async()=>({rows:[{acquired:true}]})});}};
  await lockModule.exports.withCartLock(database,'cart_fiction',async()=>{
    assert.equal(lockModule.exports.ownsCartLock(database,'cart_fiction'),true);
    assert.equal(lockModule.exports.ownsCartLock({},'cart_fiction'),false);
    await lockModule.exports.withCartLock(database,'cart_fiction',async()=>{});
  });
  assert.equal(transactions,1);
  assert.equal(lockModule.exports.ownsCartLock(database,'cart_fiction'),false);
});
test('cart lock contention rejects before running the workflow',async()=>{
  let called=false;
  const database={transaction:async callback=>callback({raw:async()=>({rows:[{acquired:false}]})})};
  await assert.rejects(lockModule.exports.withCartLock(database,'cart_fiction',async()=>{called=true;}),{code:'CART_OPERATION_IN_PROGRESS'});
  assert.equal(called,false);
});
test('compensation identity is stable and a pending or refunded payment blocks reuse',async()=>{
  assert.equal(compensationOperationId('pay_fiction'),'cart_compensation_pay_fiction');
  assert.throws(()=>compensationOperationId('invalid'));
  for(const state of ['pending','needs_review','provider_confirmed','completed']) {
    const service=new CartCompensation({async raw(){return {rows:[{state}]};}});
    await assert.rejects(service.assertPaymentReusable('pay_fiction'),{
      code:['completed','provider_confirmed'].includes(state)?'PAYMENT_COMPENSATED':'PAYMENT_COMPENSATION_PENDING'
    });
  }
  await new CartCompensation({async raw(){return {rows:[]};}}).assertPaymentReusable('pay_fiction');
});
test('compensation rejects a payment unrelated to the cart before refunding',async()=>{
  let called=false;
  const service=new CartCompensation({async raw(){return {rows:[]};}});
  await assert.rejects(service.compensate({async refundPayment(){called=true;}},'cart_fiction','pay_fiction'),/does not belong/);
  assert.equal(called,false);
});

function store() {
  let row;
  const database={
    async raw(sql,args=[]) {
      if(sql.startsWith('INSERT')) row ||= {operation_id:args[0],payment_id:args[1],amount:args[2],provider_key:args[3],state:'pending',attempts:0};
      else if(sql.startsWith('SELECT pg_try'))return {rows:[{acquired:true}]};
      else if(sql.startsWith('SELECT'))return {rows:[{...row}]};
      else if(sql.includes('attempts=attempts+1'))row.attempts++;
      else if(sql.includes("state='provider_confirmed'")) {row.state='provider_confirmed';row.provider_refund_id=args[0];}
      else if(sql.includes("state='completed'"))row.state='completed';
      else if(sql.includes("state='needs_review'"))row.state='needs_review';
      else throw Error('Unexpected SQL');
      return {rows:[]};
    },
    transaction(callback){return callback(this);}
  };
  return database;
}
test('response loss retains the key across fresh coordinators and duplicate requests',async()=>{
  const db=store(),effects=new Set(),refunds=[];
  let lost=false,calls=0;
  const payment={
    async retrievePayment(){return {refunds};},
    async refundPayment(request) {
      calls++;
      const context=currentRefundOperation();
      effects.add(context.key);
      if(!lost){lost=true;throw Error('response lost');}
      await context.confirm('ref_local');
      refunds.push({id:'ref_local',metadata:request.metadata});
      return {refunds};
    }
  };
  const request={operation_id:'operation',payment_id:'pay_fiction',amount:40};
  await assert.rejects(new RefundRecovery(db).refund(payment,request),/response lost/);
  await new RefundRecovery(db).refund(payment,request);
  await new RefundRecovery(db).refund(payment,request);
  assert.equal(effects.size,1);assert.equal(refunds.length,1);assert.equal(calls,2);
  assert.equal(currentRefundOperation(),undefined);
  await assert.rejects(new RefundRecovery(db).refund(payment,{...request,amount:41}),{code:'REFUND_OPERATION_CONFLICT'});
});
test('an unacknowledged native reservation requires controlled review',async()=>{
  const db=store();
  const payment={async retrievePayment(){return {refunds:[{id:'reserved',metadata:{recovery_operation:'operation'}}]};},async refundPayment(){throw Error('Must not call provider');}};
  const request={operation_id:'operation',payment_id:'pay_fiction',amount:40};
  await assert.rejects(new RefundRecovery(db).refund(payment,request),{code:'REFUND_REVIEW_REQUIRED'});
  await assert.rejects(new RefundRecovery(db).refund(payment,request),{code:'REFUND_REVIEW_REQUIRED'});
});

test('pre-provider failure retains pending intent and missing Stripe evidence requires review',async()=>{
  const db=store();let effects=0;
  const request={operation_id:'operation',payment_id:'pay_fiction',amount:40};
  const payment={
    retrievePayment:async()=>({refunds:[]}),
    refundPayment:async()=>{throw Object.assign(Error('Fictitious failure before provider'),{code:'A2_BEFORE_PROVIDER'});}
  };
  await assert.rejects(new RefundRecovery(db).refund(payment,request),{code:'A2_BEFORE_PROVIDER'});
  let saved=(await db.raw('SELECT * FROM reconciliation_refund_operation')).rows[0];
  assert.equal(saved.state,'pending');assert.equal(saved.attempts,1);
  const raw=db.raw.bind(db);
  db.raw=(sql,args)=>sql.includes('FROM public.reconciliation_stripe_refund')
    ? Promise.resolve({rows:[]}):raw(sql,args);
  payment.refundPayment=async()=>{
    await currentRefundOperation().startStripeRefund({intent:'pi_fiction',currency:'eur',minor:4000});
    effects++;
  };
  await assert.rejects(new RefundRecovery(db).refund(payment,request),{code:'REFUND_REVIEW_REQUIRED'});
  saved=(await db.raw('SELECT * FROM reconciliation_refund_operation')).rows[0];
  assert.equal(saved.state,'needs_review');assert.equal(effects,0);
});
