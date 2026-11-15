'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),Module=require('node:module');
const dependency=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));
test('completed compensation finalizes its pending receipt without session lookup or financial calls',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const file=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/checkout-recovery.ts');
  const loaded=new Module(file);let state='pending',updates=0;
  const database={raw:async(sql,args)=>{
    if(sql.startsWith('SELECT stripe_session_id'))return {rows:state==='pending'?[{stripe_session_id:'cs_fiction',cart_id:'cart_fiction',payment_session_id:'payses_deleted'}]:[]};
    if(sql.includes('SELECT o.state,o.payment_id')) {
      assert.deepEqual(args,['payses_deleted']);assert.ok(!sql.includes('JOIN payment_session'));
      return {rows:[{state:'completed',payment_id:'pay_fiction'}]};
    }
    assert.ok(sql.startsWith("UPDATE reconciliation_checkout_receipt SET state='compensated'"));
    assert.deepEqual(args,['cs_fiction']);updates++;state='compensated';return {rows:[]};
  }};
  const forbidden=()=>assert.fail('No payment, refund, session recreation or webhook call allowed');
  loaded.require=name=>({
    '@medusajs/framework/utils':{ContainerRegistrationKeys:{PG_CONNECTION:'database'}},
    './cart-lock':{withCartLock:async(db,id,callback)=>{assert.equal(db,database);assert.equal(id,'cart_fiction');return callback();}},
    './cart-compensation':{CartCompensation:forbidden},
    './checkout-protection':{withProtectedCheckout:forbidden},
    './protected-checkout':{processCheckoutSession:forbidden}
  })[name]||require(name);
  loaded._compile(dependency('typescript').transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:1,target:8}}).outputText,file);
  const container={resolve:key=>{assert.equal(key,'database');return database;}};
  assert.deepEqual(await loaded.exports.recoverCheckoutReceipts(container,new Proxy({},{get:forbidden}),forbidden),[{sessionId:'cs_fiction',ok:true}]);
  assert.equal(state,'compensated');assert.equal(updates,1);
  assert.deepEqual(await loaded.exports.recoverCheckoutReceipts(container,{},forbidden),[]);assert.equal(updates,1);
});
