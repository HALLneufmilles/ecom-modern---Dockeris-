'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {stockGuard}=require('./guest-stock-guard.cjs');
const Module=require('node:module');
const source=fs.readFileSync(path.resolve(__dirname,'../../server.js'),'utf8');
test('actual Express stock guard preserves Cart, token and guest proof and refuses shortage',async()=>{
  const cart={id:'cart_fiction'},token=null,proof='fictional-guest-proof';
  for(const sufficient of [true,false]){
    let calls=0;const inventory={sufficient,lines:[]};
    const guard=vm.runInNewContext('('+stockGuard(source)+')',{retrieveCartInventory:async(...args)=>{
      calls++;assert.deepEqual(args,[cart.id,token,proof]);return inventory;
    }});
    if(sufficient)assert.equal(await guard(cart,token,proof),inventory);
    else await assert.rejects(guard(cart,token,proof),{status:409,message:'insufficient_inventory'});
    assert.equal(calls,1);assert.deepEqual(cart,{id:'cart_fiction'});
  }
  assert.throws(()=>stockGuard('unexpected source'));
});
test('stock modifier requires isolated guest mode and refuses Customer or mixed modes',()=>{
  const {options}=require('./schema-copy.cjs');
  const args=['restore','--context','desktop-linux','--engine','fiction','--approved-archive','a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2','--approved-sql','b'.repeat(64),'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
  assert.equal(options([...args,'--capture','medusa-isolated','--guest-only','true','--guest-stock-only','true'])['guest-stock-only'],'true');
  assert.throws(()=>options([...args,'--capture','medusa-isolated','--guest-stock-only','true']));
  assert.throws(()=>options([...args,'--capture','medusa-isolated','--guest-only','true','--guest-stock-only','true','--guest-access-only','true']));
});

test('stock fixture uses the exact module order produced by the installed native Medusa association step',async()=>{
  const file=path.resolve(__dirname,'../../medusa/node_modules/@medusajs/core-flows/dist/sales-channel/steps/associate-locations-with-channels.js');
  const native=new Module(file);let expected;
  native.require=name=>name==='@medusajs/framework/workflows-sdk'?{createStep:(_name,invoke)=>invoke,StepResponse:class{}}:
    name==='@medusajs/framework/utils'?{ContainerRegistrationKeys:{LINK:'link'},Modules:{SALES_CHANNEL:'sales_channel',STOCK_LOCATION:'stock_location'}}:require(name);
  native._compile(fs.readFileSync(file,'utf8'),file);
  await native.exports.associateLocationsWithSalesChannelsStep({links:[{sales_channel_id:'sc_fiction',location_id:'sloc_fiction'}]},
    {container:{resolve:()=>({create:async rows=>{expected=rows[0];return [];}})}});
  const fixtureFile=path.join(__dirname,'pay-guest-stock.cjs'),fixture=new Module(fixtureFile),links=[];
  fixture.require=name=>name==='./utils/cart-inventory-availability.js'?{}:require(name);
  fixture._compile(fs.readFileSync(fixtureFile,'utf8'),fixtureFile);
  const modules={
    cart:{retrieveCart:async()=>({id:'cart_fiction',customer_id:null,sales_channel_id:'sc_fiction',items:[{variant_id:'variant_fiction'}]})},
    product:{updateProductVariants:async()=>{}},stock_location:{createStockLocations:async()=>({id:'sloc_fiction'})},
    inventory:{createInventoryItems:async()=>({id:'iitem_fiction'}),createInventoryLevels:async()=>{}},
    link:{create:async link=>links.push(link)},
  };
  await fixture.exports.prepareGuestStock({resolve:key=>modules[key]}, {}, {cart_id:'cart_fiction'},2);
  assert.deepEqual(links[0],expected);
  assert.deepEqual(Object.keys(links[0]),Object.keys(expected),'Medusa remoteLink.create resolves the ordered module pair');
});
