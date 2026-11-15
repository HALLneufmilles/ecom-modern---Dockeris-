'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const dependency=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));

test('a pending Stripe refund is re-read and only succeeded evidence confirms Medusa',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const records=[],confirmed=[];
  let known=null,created=0,status='pending',amount=1800;
  const context={
    key:'a2_fiction',startStripeRefund:async()=>known,
    recordStripeRefund:async(id,state)=>{known=id;records.push(state);},
    confirm:async id=>confirmed.push(id)
  };
  const filename=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-checkout/service.ts');
  const compiled=new Module(filename);
  compiled.filename=filename;
  compiled.require=id=>id==='../stripe-reconciliation/refund-recovery'
    ? {currentRefundOperation:()=>context}:dependency(id);
  compiled._compile(dependency('@swc/core').transformSync(fs.readFileSync(filename,'utf8'),{
    jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}
  }).code,filename);
  const provider=new compiled.exports.default({}, {apiKey:'sk_test_fiction',environment:'test'});
  const receipt=()=>({id:'re_fiction',payment_intent:'pi_fiction',currency:'eur',amount,status});
  provider.stripe_={
    checkout:{sessions:{retrieve:async()=>({currency:'eur',payment_intent:'pi_fiction'})}},
    refunds:{
      create:async(_input,options)=>{assert.equal(options.idempotencyKey,'a2_fiction');created++;return receipt();},
      retrieve:async id=>{assert.equal(id,'re_fiction');return receipt();}
    }
  };
  const input={amount:18,data:{id:'cs_fiction'},context:{idempotency_key:'ref_fiction'}};
  await assert.rejects(provider.refundPayment(input),/requires reconciliation/);
  assert.deepEqual(confirmed,[]);
  status='succeeded';
  await provider.refundPayment(input);
  assert.equal(created,1);
  assert.deepEqual(records,['pending','succeeded']);
  assert.deepEqual(confirmed,['ref_fiction']);
  amount=1700;
  await assert.rejects(provider.refundPayment(input),/Inconsistent Stripe refund evidence/);
  assert.deepEqual(confirmed,['ref_fiction']);
});

test('evidence migration requires a transaction and queues only the selected SQL',async()=>{
  const dir=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations');
  const {Migration20261110000000:Migration}=require(path.join(dir,'Migration20261110000000.js'));
  const migration=new Migration();
  await assert.rejects(migration.up(),/requires a transaction/);
  assert.deepEqual(migration.getQueries(),[]);
  migration.setTransactionContext({});
  await migration.up();
  assert.deepEqual(migration.getQueries(),[fs.readFileSync(path.join(dir,'stripe-refund-evidence.sql'),'utf8')]);
  assert.throws(()=>migration.down(),/cannot be reverted/);
});
