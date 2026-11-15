'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const dependency=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));
const file=path.resolve(__dirname,'../../medusa/apps/backend/src/loaders/protected-checkout.ts');
const loaded=new Module(file);
loaded.require=name=>name==='@medusajs/framework/utils'?{ContainerRegistrationKeys:{PG_CONNECTION:'database'}}
  :name==='../modules/stripe-reconciliation/checkout-protection'?{checkoutProtectionEnabled:()=>process.env.MVDW_PAY_PROTECTION_ENABLED==='true'}
  :dependency(name);
loaded._compile(dependency('typescript').transpileModule(fs.readFileSync(file,'utf8'),{
  compilerOptions:{module:1,target:8}
}).outputText,file);
const validate=loaded.exports.default;
test('activation refuses unsafe startup conditions and accepts the prepared restricted schema',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const keys=['MVDW_PAY_PROTECTION_ENABLED','STRIPE_CHECKOUT_ENVIRONMENT','STRIPE_API_KEY','STRIPE_WEBHOOK_SECRET'];
  const previous=keys.map(key=>process.env[key]);
  const safe={rolsuper:false,rolcreaterole:false,rolcreatedb:false,ddl:false,owns_tables:false};
  const tables=[];
  let identity=safe,triggers=14,missing=false;
  const container={resolve:key=>{
    assert.equal(key,'database');
    return {raw:async sql=>{
      if(sql.includes('r.rolsuper'))return {rows:[identity]};
      if(sql.includes('pg_catalog.pg_trigger'))return {rows:[{n:triggers}]};
      assert.match(sql,/^SELECT \* FROM public\.reconciliation_[a-z_]+ LIMIT 0$/);
      if(missing)throw Error('Fictitious missing migration');
      tables.push(sql);return {rows:[]};
    }};
  }};
  try {
    process.env.MVDW_PAY_PROTECTION_ENABLED='false';
    await validate({container:{resolve:()=>assert.fail('Disabled loader must not access PostgreSQL')}});
    Object.assign(process.env,{MVDW_PAY_PROTECTION_ENABLED:'true',STRIPE_CHECKOUT_ENVIRONMENT:'test',
      STRIPE_API_KEY:'sk_test_fiction',STRIPE_WEBHOOK_SECRET:'whsec_fiction'});
    await validate({container});assert.equal(tables.length,4);
    for(const field of Object.keys(safe)) {
      identity={...safe,[field]:true};
      await assert.rejects(validate({container}),/restricted application PostgreSQL role/);
    }
    identity=safe;triggers=13;
    await assert.rejects(validate({container}),/capture triggers are incomplete/);
    triggers=14;missing=true;
    await assert.rejects(validate({container}),/missing migration/);
    missing=false;process.env.STRIPE_CHECKOUT_ENVIRONMENT='production';
    await assert.rejects(validate({container}),/Stripe test configuration/);
  } finally {
    keys.forEach((key,index)=>{if(previous[index]===undefined)delete process.env[key];else process.env[key]=previous[index];});
  }
});
