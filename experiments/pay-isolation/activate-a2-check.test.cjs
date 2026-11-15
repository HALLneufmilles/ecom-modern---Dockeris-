'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
test('activation probe validates restricted runtime without writes and rejects unsafe conditions',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const keys=['DATABASE_URL','STRIPE_API_KEY','STRIPE_WEBHOOK_SECRET','MVDW_PAY_PROTECTION_ENABLED','STRIPE_CHECKOUT_ENVIRONMENT'];
  const previous=keys.map(k=>process.env[k]),oldExit=process.exitCode;
  const messages=[];t.mock.method(console,'log',m=>messages.push(m));t.mock.method(console,'error',m=>messages.push(m));
  const file=path.join(__dirname,'activate-a2-check.cjs');
  let queries=[],connections=0,privilege=true,pool=1,health=200;
  const names=['cart','order','payment_collection','payment_session','cart_payment_collection','order_cart','order_payment_collection'];
  const loaded=new Module(file);
  loaded.require=name=>name==='pg'?{Client:class {
    async connect(){connections++;}async end(){}
    async query(sql){queries.push(sql);
      if(sql.includes('r.rolsuper'))return {rows:[{db:'medusa',usr:'mvdw_capture_app',rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolbypassrls:false,rolreplication:false,ddl:false}]};
      if(sql.includes('FROM pg_class'))return {rows:names.map(relname=>({relname,dml:privilege,truncates:false,owner:'mvdw_capture_owner'}))};
      if(sql.includes('pg_stat_activity'))return {rows:[{n:pool}]};
      assert.ok(sql.startsWith('SELECT * FROM public.reconciliation_')||sql.startsWith('BEGIN READ ONLY')||sql==='COMMIT');
      return {rows:[]};
    }
  }}:name==='node:http'?{get:(_url,callback)=>{
    const request={setTimeout(){},on(){},destroy(){}};
    process.nextTick(()=>callback({statusCode:health,resume(){}}));return request;
  }}:require(name);
  loaded._compile(fs.readFileSync(file,'utf8'),file);
  try {
    Object.assign(process.env,{DATABASE_URL:'postgresql://mvdw_capture_app:fiction@postgres:5432/medusa',
      STRIPE_API_KEY:'sk_test_fiction',STRIPE_WEBHOOK_SECRET:'whsec_fiction',MVDW_PAY_PROTECTION_ENABLED:'true',STRIPE_CHECKOUT_ENVIRONMENT:'test'});
    await loaded.exports.check({preflight:true});
    assert.equal(messages.pop(),'A2_ACTIVATION_PREFLIGHT=SUCCESS');
    await loaded.exports.check({preflight:false});assert.equal(messages.pop(),'A2_ACTIVATION_RUNTIME=SUCCESS');
    privilege=false;await loaded.exports.check({preflight:true});
    assert.match(messages.pop(),/FAILED stage=application-grants/);privilege=true;
    pool=0;await loaded.exports.check({preflight:false});assert.match(messages.pop(),/FAILED stage=backend-pool/);pool=1;
    health=503;await loaded.exports.check({preflight:false});assert.match(messages.pop(),/FAILED stage=health/);
    const before=connections;
    process.env.STRIPE_API_KEY='sk_live_fiction';await loaded.exports.check({preflight:true});
    assert.match(messages.pop(),/FAILED stage=stripe-test-configuration/);assert.equal(connections,before);
    assert.ok(queries.every(sql=>/^(SELECT|BEGIN READ ONLY|COMMIT)/.test(sql)));
  } finally {keys.forEach((k,i)=>{if(previous[i]===undefined)delete process.env[k];else process.env[k]=previous[i];});process.exitCode=oldExit;}
});
