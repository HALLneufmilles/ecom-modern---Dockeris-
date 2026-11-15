'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {processConfirmedEvent}=require('./pay01-event-handler.cjs');
test('confirmed event resolves one captured payment before completion',async()=>{
  let completed=0;
  const database={raw:async(sql,args)=>{assert.deepEqual(args,['payses_fiction']);return {rows:sql.includes('payment_session_id')?[]:[{cart_id:'cart_fiction',amount:'100',currency_code:'eur'}]};}};
  const service={authorizePaymentSession:async()=>({id:'pay_fiction'}),capturePayment:async()=>{}};
  const result=await processConfirmedEvent({container:{resolve:()=>service},database,lock:async(_db,_cart,fn)=>fn(),verify:async()=>({action:'successful',session_id:'payses_fiction',amount:100,currency:'eur'}),complete:async(_container,_database,cart,payment)=>{completed++;assert.equal(cart,'cart_fiction');assert.equal(payment,'pay_fiction');return 'order_fiction';}},{});
  assert.equal(result,'order_fiction');assert.equal(completed,1);
});
test('unconfirmed or ambiguous events cannot invoke completion',async()=>{
  let calls=0;
  for(const confirmed of [{action:'pending',session_id:'payses_fiction',amount:100,currency:'eur'},{action:'successful',session_id:'bad',amount:100,currency:'eur'}]) {
    await assert.rejects(processConfirmedEvent({database:{raw:async()=>{calls++;}},verify:async()=>confirmed,complete:async()=>{calls++;}},{}),{code:'EVENT_NOT_CONFIRMED'});
  }
  for(const rows of [[],[{},{ }]]) {
    await assert.rejects(processConfirmedEvent({database:{raw:async()=>({rows})},verify:async()=>({action:'successful',session_id:'payses_fiction',amount:100,currency:'eur'}),complete:async()=>{calls++;}},{}),{code:'PAYMENT_ASSOCIATION_UNCERTAIN'});
  }
  assert.equal(calls,0);
});
test('amount mismatches fail before authorization',async()=>{
  let calls=0;
  await assert.rejects(processConfirmedEvent({
    database:{raw:async()=>({rows:[{cart_id:'cart_fiction',amount:'99',currency_code:'eur'}]})},
    verify:async()=>({action:'successful',session_id:'payses_fiction',amount:100,currency:'eur'}),
    complete:async()=>{calls++;},lock:async()=>{calls++;}
  },{}),{code:'PAYMENT_AMOUNT_MISMATCH'});
  assert.equal(calls,0);
});
test('a previously captured payment is reused without authorization or capture',async()=>{
  const database={raw:async(sql)=>({rows:sql.includes('payment_session_id')
    ? [{id:'pay_fiction',captured_at:'2026-01-01'}] : [{cart_id:'cart_fiction',amount:'100',currency_code:'eur'}]})};
  const result=await processConfirmedEvent({
    database,container:{resolve:()=>({authorizePaymentSession:()=>{throw Error('unexpected authorization');},capturePayment:()=>{throw Error('unexpected capture');}})},
    lock:async(_db,_cart,fn)=>fn(),verify:async()=>({action:'successful',session_id:'payses_fiction',amount:100,currency:'eur'}),
    complete:async(_c,_d,_cart,payment)=>payment
  },{});
  assert.equal(result,'pay_fiction');
});
