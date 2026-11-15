'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
test('single resume refuses another payment and never retries an HTTP failure',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const keys=['STRIPE_API_KEY','STRIPE_WEBHOOK_SECRET','STRIPE_CHECKOUT_ENVIRONMENT','MVDW_PAY_PROTECTION_ENABLED','DATABASE_URL'];
  const previous=keys.map(k=>process.env[k]),exit=process.exitCode;
  t.mock.method(console,'log',()=>{});t.mock.method(console,'error',()=>{});
  let wrong=true,calls=0,connects=0;
  const session={id:'cs_fiction',livemode:false,payment_status:'paid',payment_intent:'pi_fiction',amount_total:18800,currency:'eur',metadata:{medusa_cart_id:'cart_fiction',medusa_payment_session_id:'payses_fiction'}};
  const file=path.join(__dirname,'resume-a2-purchase.cjs'),loaded=new Module(file);
  loaded.require=name=>name==='stripe'?class {
    events={retrieve:async()=>({id:'evt_fiction',type:'checkout.session.completed',livemode:false,data:{object:{...session,payment_intent:wrong?'pi_other':'pi_fiction'}}})};
    checkout={sessions:{retrieve:async()=>session}};
    paymentIntents={retrieve:async()=>({id:'pi_fiction',livemode:false,status:'succeeded',amount_received:18800,currency:'eur',latest_charge:{captured:true,amount_refunded:0}})};
    webhooks={generateTestHeaderString:()=> 'fictional-signature'};
  }:name==='pg'?{Client:class {
    async connect(){connects++;}async end(){}
    async query(sql){
      assert.ok(/^(BEGIN READ ONLY|SELECT|COMMIT)/.test(sql));
      return {rows:sql.includes('JOIN cart_payment_collection')?[{id:'payses_fiction'}]:[]};
    }
  }}:name==='node:http'?{request:(options,callback)=>{
    calls++;assert.equal(options.hostname,'127.0.0.1');assert.equal(options.path,'/hooks/stripe-checkout');
    return {setTimeout(){},on(){},end(){callback({statusCode:500,resume(){},on:(_name,fn)=>fn()});}};
  }}:require(name);
  loaded._compile(fs.readFileSync(file,'utf8'),file);
  try {
    Object.assign(process.env,{STRIPE_API_KEY:'sk_test_fiction',STRIPE_WEBHOOK_SECRET:'whsec_fiction',STRIPE_CHECKOUT_ENVIRONMENT:'test',MVDW_PAY_PROTECTION_ENABLED:'true',DATABASE_URL:'postgresql://mvdw_capture_app:fiction@postgres/medusa'});
    await loaded.exports.resume({eventId:'evt_fiction',paymentIntent:'pi_fiction'});
    assert.equal(calls,0);assert.equal(connects,0);
    wrong=false;await loaded.exports.resume({eventId:'evt_fiction',paymentIntent:'pi_fiction'});
    assert.equal(calls,1);assert.equal(process.exitCode,1);
  }finally {keys.forEach((k,i)=>{if(previous[i]===undefined)delete process.env[k];else process.env[k]=previous[i];});process.exitCode=exit;}
});
