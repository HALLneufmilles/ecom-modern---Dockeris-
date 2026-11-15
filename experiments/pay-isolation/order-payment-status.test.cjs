'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),Module=require('node:module');
const root=path.resolve(__dirname,'../../medusa/node_modules/@medusajs');
const utils={...require(path.join(root,'utils/dist/totals/math.js')),...require(path.join(root,'utils/dist/totals/big-number.js')),
  ...require(path.join(root,'utils/dist/common/is-defined.js')),...require(path.join(root,'utils/dist/defaults/currencies.js'))};
const file=path.join(root,'core-flows/dist/order/utils/aggregate-status.js');
const native=new Module(file);native.require=id=>{assert.equal(id,'@medusajs/framework/utils');return utils;};
native._compile(fs.readFileSync(file,'utf8'),file);
const status=collections=>native.exports.getLastPaymentStatus({currency_code:'eur',payment_collections:collections});
const mixed={id:'paycol_fiction',currency_code:'eur',amount:99,captured_amount:287,refunded_amount:188,status:'completed'};
test('installed Medusa status reproduces refund contamination despite a positive net payment',()=>{
  assert.equal(mixed.captured_amount-mixed.refunded_amount,99);
  assert.equal(status([mixed]),'refunded');
  assert.equal(status([{...mixed,captured_amount:99,refunded_amount:0}]),'captured');
  assert.equal(status([{...mixed,amount:188,captured_amount:188},{...mixed,captured_amount:99,refunded_amount:0}]),'partially_refunded');
});
test('Order 40 diagnostic performs scoped reads and calls the installed native calculator',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const old=process.env.DATABASE_URL,oldExit=process.exitCode,logs=[],queries=[];
  t.mock.method(console,'log',line=>logs.push(line));
  const sourceFile=path.join(__dirname,'diagnose-a2-order.cjs'),loaded=new Module(sourceFile);
  loaded.require=id=>id==='pg'?{Client:class {
    async connect(){}async end(){}
    async query(sql,args){queries.push(sql);
      if(sql.startsWith('BEGIN')||sql==='COMMIT')return {rows:[]};
      assert.ok(sql.startsWith('SELECT'));assert.ok(args && args.length===1);
      if(sql.includes('FROM public."order"')){assert.deepEqual(args,[40]);return {rows:[{id:'order_fiction',display_id:40,currency_code:'eur'}]};}
      if(sql.includes('SELECT cart_id FROM order_cart'))return {rows:[{cart_id:'cart_fiction'}]};
      if(sql.includes('FROM order_payment_collection'))return {rows:[mixed]};
      return {rows:[]};
    }
  }}:id==='/medusa/node_modules/@medusajs/core-flows/dist/order/utils/aggregate-status.js'?native.exports:require(id);
  loaded._compile(fs.readFileSync(sourceFile,'utf8'),sourceFile);
  try {
    process.env.DATABASE_URL='postgresql://mvdw_capture_app:fiction@postgres/medusa';
    await loaded.exports.diagnose({orderNumber:40});
    assert.equal(logs.at(-1),'A2_ORDER_READ_ONLY=SUCCESS');
    assert.ok(logs.includes('A2_ORDER_NATIVE_STATUS={"payment_status":"refunded"}'));
    assert.ok(queries[0].includes('REPEATABLE READ READ ONLY'));
    assert.ok(!logs.join('').includes('postgresql://'));
  }finally{if(old===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=old;process.exitCode=oldExit;}
});
