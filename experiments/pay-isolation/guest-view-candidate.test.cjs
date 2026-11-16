'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),Module=require('node:module');
const {viewCandidate}=require('./guest-view-candidate.cjs');
const filename=path.resolve(__dirname,'../../medusa/apps/backend/src/api/guest-order-access.ts');
const source=fs.readFileSync(filename,'utf8'),candidate=viewCandidate(source);
const dependency=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));
function fixture(options={}){
  let reads=0,checks=0;
  const module=new Module(filename);
  const order={id:'order_fiction',status:'pending',customer_id:null,display_id:1,total:100,currency_code:'eur',payment_status:'captured',fulfillment_status:'not_fulfilled',
    email:'private@example.invalid',shipping_address:{address_1:'private'},metadata:{private:true},payment_collections:[{data:'private'}],
    items:[{title:'Fiction',quantity:1,unit_price:100,metadata:{private:true}}],...options.order};
  module.require=name=>name==='@medusajs/medusa/core-flows'?{getOrderDetailWorkflow:()=>({run:async({input})=>{
    reads++;assert.equal(input.order_id,'order_fiction');
    assert.ok(!input.fields.includes('email'));assert.ok(input.fields.includes('total'));
    return {result:order};
  }})}:assert.fail('Unexpected runtime import '+name);
  module._compile(dependency('typescript').transpileModule(candidate,{compilerOptions:{module:1,target:8}}).outputText,filename);
  const verify=async()=>{checks++;return !options.invalid && !(options.lost&&checks>1);};
  const container={resolve:name=>{
    assert.equal(name,'guestOrderAccess');
    return {verifyGuestOrderAccess:options.session?()=>assert.fail('Session must not be checked as access token'):verify,
      verifyGuestOrderSession:options.session?verify:()=>assert.fail('Access token must not be checked as session')};
  }};
  return {read:()=>module.exports.retrieveGuestOrderForAccessToken(container,'order_fiction','fictional-secret',!!options.session),counts:()=>({reads,checks})};
}
test('pending guest projection uses native totals and checks token/session before and after retrieval',async()=>{
  for(const session of [false,true]){
    const f=fixture({session}),view=await f.read();
    assert.equal(view.status,'pending');assert.equal(view.total,100);assert.equal(view.payment_status,'captured');
    assert.deepEqual(f.counts(),{reads:1,checks:2});
    assert.ok(!JSON.stringify(view).includes('private'));assert.ok(!JSON.stringify(view).includes('fictional-secret'));
    for(const key of ['email','customer_id','metadata','payment_collections','shipping_address'])assert.equal(Object.hasOwn(view,key),false);
  }
});
test('invalid or changed authorization, cross-Order, Customer and canceled results are refused',async()=>{
  const invalid=fixture({invalid:true});assert.equal(await invalid.read(),null);assert.equal(invalid.counts().reads,0);
  for(const options of [{lost:true},{order:{id:'order_other'}},{order:{customer_id:'cus_other'}},{order:{status:'canceled'}}]){
    assert.equal(await fixture(options).read(),null);
  }
  assert.throws(()=>viewCandidate('unexpected source'));
  assert.ok(source.includes('if (order.status !== "completed" || order.customer_id) return null'));
});
test('guest view modifier cannot run outside isolated guest access mode',()=>{
  const {options}=require('./schema-copy.cjs');
  const args=['restore','--context','desktop-linux','--engine','fiction','--approved-archive','a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2','--approved-sql','b'.repeat(64),'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
  assert.equal(options([...args,'--capture','medusa-isolated','--guest-access-only','true','--guest-view-only','true'])['guest-view-only'],'true');
  assert.throws(()=>options([...args,'--guest-view-only','true']));
  assert.throws(()=>options([...args,'--capture','medusa-isolated','--guest-only','true','--guest-view-only','true']));
});
