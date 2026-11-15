'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
test('purchase diagnostic only reads the exact test payment and bounded PostgreSQL state',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const keys=['STRIPE_API_KEY','MVDW_PAY_PROTECTION_ENABLED','DATABASE_URL'];
  const previous=keys.map(k=>process.env[k]),oldExit=process.exitCode,messages=[],sqls=[];
  let stripeError;
  t.mock.method(console,'log',m=>messages.push(m));t.mock.method(console,'error',m=>messages.push(m));
  const file=path.join(__dirname,'diagnose-a2-purchase.cjs'),loaded=new Module(file);
  loaded.require=name=>name==='stripe'?class {
    paymentIntents={retrieve:async id=>{assert.equal(id,'pi_fiction');if(stripeError)throw stripeError;return {id,livemode:false,status:'succeeded',amount:18800,amount_received:18800,currency:'eur',latest_charge:{amount_refunded:0},metadata:{medusa_payment_session_id:'payses_fiction'}};}};
    checkout={sessions:{list:async input=>{assert.deepEqual(input,{payment_intent:'pi_fiction',limit:2});return {has_more:false,data:[{id:'cs_fiction',livemode:false,payment_intent:'pi_fiction',payment_status:'paid',amount_total:18800,metadata:{medusa_cart_id:'cart_fiction',medusa_payment_session_id:'payses_fiction'},success_url:'http://127.0.0.1:5000/stripe-checkout/return?session_id=cs_fiction'}]};}}};
    refunds={list:async input=>{assert.deepEqual(input,{payment_intent:'pi_fiction',limit:10});return {data:[],has_more:false};}};
  }:name==='pg'?{Client:class {
    async connect(){} async end(){}
    async query(sql,params){sqls.push(sql);
      if(sql.startsWith('SELECT current_database'))return {rows:[{db:'medusa',usr:'mvdw_capture_app'}]};
      if(sql.startsWith('SELECT'))assert.ok(params && params.every(value=>['cart_fiction','payses_fiction','cs_fiction'].includes(value)));
      else assert.ok(sql.startsWith('BEGIN READ ONLY')||sql==='COMMIT');
      return {rows:[]};
    }
  }}:require(name);
  loaded._compile(fs.readFileSync(file,'utf8'),file);
  try {
    Object.assign(process.env,{STRIPE_API_KEY:'sk_test_fiction',MVDW_PAY_PROTECTION_ENABLED:'true',DATABASE_URL:'postgresql://mvdw_capture_app:fiction@postgres/medusa'});
    await loaded.exports.diagnose({paymentIntent:'pi_fiction'});
    assert.equal(messages.at(-1),'A2_PURCHASE_READ_ONLY=SUCCESS');
    assert.equal(sqls[0].startsWith('BEGIN READ ONLY'),true);
    assert.equal(messages.some(m=>m.includes('sk_test_fiction')),false);
    assert.ok(messages.find(m=>m.startsWith('A2_PURCHASE_ROUTING=')).includes('"native_session_marker_present":false'));
    const count=sqls.length;
    stripeError=Object.assign(Error('Fictional message containing sk_test_fiction'),{code:'resource_missing',type:'StripeInvalidRequestError',statusCode:404});
    await loaded.exports.diagnose({paymentIntent:'pi_fiction'});
    assert.equal(messages.at(-1),'A2_PURCHASE_DIAG_FAILED stage=stripe-intent-read code=resource_missing type=StripeInvalidRequestError http=404');
    assert.equal(sqls.length,count);
    assert.equal(messages.some(m=>m.includes('sk_test_fiction')),false);
  } finally {keys.forEach((k,i)=>{if(previous[i]===undefined)delete process.env[k];else process.env[k]=previous[i];});process.exitCode=oldExit;}
});
