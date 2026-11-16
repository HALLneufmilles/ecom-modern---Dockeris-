'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const net = require('node:net');
let stage='barrier';
let transientPassword='';
function safeFailureMessage(error) {
  let message=String(error?.message||'Unknown runtime failure');
  if(transientPassword) message=message.split(transientPassword).join('[redacted]');
  return message
    .replace(/(?:postgres(?:ql)?|https?):\/\/[^\s"'<>]+/gi,'[redacted-url]')
    .replace(/(?:password|secret|token|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi,'[redacted-secret]')
    .replace(/[\r\n\x00-\x1f]/g,' ').slice(0,800);
}
function verifyMedusaVersions(dependencies) {
  for (const name of ['medusa','framework','modules-sdk']) {
    const file=require('node:path').join(dependencies,'@medusajs',name,'package.json');
    const manifest=JSON.parse(fs.readFileSync(file,'utf8'));
    assert.equal(manifest.name,'@medusajs/'+name);
    assert.equal(manifest.version,'2.19.0');
  }
}
function barrier(fs = require('node:fs')) {
  assert.deepEqual(fs.readdirSync('/sys/class/net'), ['lo']);
  assert.equal(fs.readFileSync('/proc/net/route','utf8').trim().split('\n').length, 1);
  for (const line of fs.readFileSync('/proc/net/ipv6_route','utf8').trim().split('\n').filter(Boolean))
    assert.equal(line.trim().split(/\s+/).at(-1), 'lo');
  assert.match(fs.readFileSync('/proc/self/status','utf8'), /CapEff:\s+0+\n/);
  assert.match(fs.readFileSync('/proc/self/status','utf8'), /NoNewPrivs:\s+1\n/);
}
async function probe(host, port) {
  return new Promise(resolve => { const s=net.connect({host,port});
    const done=v=>{s.destroy();resolve(v);}; s.setTimeout(1000,()=>done(false));
    s.on('error',()=>done(false)); s.on('connect',()=>done(true)); });
}
async function main() {
  barrier(); // Before any dependency import or configuration load.
  assert.ok(await probe('127.0.0.1',5432));
  for(const ip of ['1.1.1.1','169.254.169.254']) assert.equal(await probe(ip,443),false);
  if(process.argv[2]==='barrier') { console.log('NETWORK_BARRIER=SUCCESS'); return; }
  stage='dependency-versions';
  assert.equal(process.versions.node,'22.23.2');
  verifyMedusaVersions('/lab/node_modules');
  stage='native-binaries';
  require('@swc/core').transformSync('const value = 1',{jsc:{parser:{syntax:'ecmascript'}}});
  require('esbuild').transformSync('const value = 1',{loader:'js'});
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  assert.match(input.db,/^mvdw_schema_it_[a-f0-9]{8}$/);
  assert.match(input.password,/^[a-f0-9]{64}$/);
  transientPassword=input.password;
  assert.ok(Object.keys(process.env).every(k=>['PATH','HOME','NODE_ENV','MEDUSA_DISABLE_TELEMETRY'].includes(k)));
  if (process.argv[2] === 'migrate') {
    stage='capture-migration';
    const {MikroORM}=require('@medusajs/framework/mikro-orm/postgresql');
    const {Migrator}=require('@medusajs/framework/mikro-orm/migrations');
    const {Migration20261107000000: Capture}=require('./Migration20261107000000.js');
    const {Migration20261108000000: Refund}=require('./Migration20261108000000.js');
    const {Migration20261110000000: StripeEvidence}=require('./Migration20261110000000.js');
    const {Migration20261110010000: CheckoutReceipt}=require('./Migration20261110010000.js');
    const migrations=[Capture,Refund,StripeEvidence,CheckoutReceipt];
    const orm=await MikroORM.init({
      clientUrl:`postgresql://mvdw_capture_migrator:${input.password}@127.0.0.1:5432/${input.db}`,
      driverOptions:{connection:{options:'-c role=mvdw_capture_owner -c statement_timeout=10000 -c lock_timeout=3000'}},
      discovery:{warnWhenNoEntities:false}, entities:[], extensions:[Migrator],
      migrations:{migrationsList:migrations,tableName:'capture_migrations.history',snapshot:false,
        transactional:true,allOrNothing:true,disableForeignKeys:false}
    });
    try {
      stage='migration-identity';
      const [identity]=await orm.em.getConnection().execute('select current_database() db, session_user login, current_user owner');
      assert.deepEqual(identity,{db:input.db,login:'mvdw_capture_migrator',owner:'mvdw_capture_owner'});
      const migrator=orm.getMigrator();
      stage='migration-pending';
      assert.deepEqual((await migrator.getPendingMigrations()).map(m=>m.name),migrations.map(m=>m.name));
      stage='migration-apply';
      await migrator.up();
      stage='migration-replay';
      assert.deepEqual(await migrator.getPendingMigrations(),[]);
      assert.deepEqual(await migrator.up(),[]);
      assert.deepEqual((await migrator.getExecutedMigrations()).map(m=>m.name),migrations.map(m=>m.name));
    } finally { await orm.close(true); }
    console.log('CAPTURE_MIGRATION_AND_REPLAY=SUCCESS'); return;
  }
  assert.ok(['native','pay02-fail','pay02-resume','pay01-fail','pay01-resume','workflow-success','workflow-fail','workflow-resume',
    'workflow-operational-success','workflow-operational-fail','workflow-operational-resume','workflow-collection-fail','workflow-collection-retry'].includes(process.argv[2]));
  if(process.argv[2].startsWith('workflow-')) process.env.A2_FULL_WORKFLOW='1';
  process.env.DATABASE_URL=`postgresql://mvdw_capture_app:${input.password}@127.0.0.1:5432/${input.db}`;
  stage='dependency-load';
  process.chdir('/lab/app');
  const {initializeContainer}=require('@medusajs/medusa/loaders/index');
  const {MedusaAppLoader}=require('@medusajs/framework');
  const {ContainerRegistrationKeys:K}=require('@medusajs/framework/utils');
  let c,app,pg;
  try {
    stage='container-initialization';
    c=await initializeContainer('/lab/app'); pg=c.resolve(K.PG_CONNECTION);
    assert.equal(pg.client.config.connection.connectionString,process.env.DATABASE_URL);
    const identity=(await pg.raw('select current_database() db, current_user usr')).rows[0];
    assert.deepEqual(identity,{db:input.db,usr:'mvdw_capture_app'});
    stage='native-module-load'; app=await new MedusaAppLoader().load();
    for(const key of ['cart','order','payment']) assert.ok(c.resolve(key));
    if(process.argv[2].startsWith('workflow-')) {
      stage=process.argv[2];
      require('./workflows/hooks/validate-complete-cart-inventory.js');
      if(process.argv[2].startsWith('workflow-collection-')) {
        await require('./pay-collection.cjs').verifyCollection(c,pg,process.argv[2].slice('workflow-collection-'.length));return;
      }
      if (process.argv[2].startsWith('workflow-operational-')) {
        await require('./pay01-operational.cjs').verifyOperationalCheckout(c,pg,process.argv[2].slice('workflow-operational-'.length),input.compensationDiagnostic===true,input.guest===true,input.guestAccess===true,input.guestView===true,input.guestStock===true,input.guestExchange===true,input.pepper);
        return;
      }
      await require('./pay01-workflow.cjs').verifyCompletion(c,pg,process.argv[2].slice(9));
      return;
    }
    if (process.argv[2].startsWith('pay01-')) {
      stage='pay01-compensation';
      await require('./pay01-compensation.cjs').testCompensation(c,pg,process.argv[2].slice(6));
      return;
    }
    if (process.argv[2].startsWith('pay02-')) {
      stage='pay02-response-loss';
      await require('./pay02-native.cjs').verifyRefundRecovery(c.resolve('payment'),pg,process.argv[2].slice(6));
      return;
    }
    stage='native-operations';
    const cart=await c.resolve('cart').createCarts({currency_code:'eur',email:'fiction@example.invalid'});
    const order=await c.resolve('order').createOrders({currency_code:'eur',email:'fiction@example.invalid'});
    const collection=await c.resolve('payment').createPaymentCollections({currency_code:'eur',amount:100});
    const session=await c.resolve('payment').createPaymentSession(collection.id,{provider_id:'pp_system_default',currency_code:'eur',amount:100,data:{}});
    assert.ok(session.id);
    assert.ok(cart.id && order.id && collection.id);
    await c.resolve('cart').updateCarts(cart.id,{email:'fiction2@example.invalid'});
    stage='native-rollback';
    await assert.rejects(c.resolve('cart').createCarts({id:'cart_isolation_rejected',currency_code:'eur'}),e=>
      [e,e.cause,e.originalError,e.driverException].some(x=>x?.code==='23514'));
    assert.equal((await pg.raw("select count(*)::int n from cart where id='cart_isolation_rejected'")).rows[0].n,0);
    // Test the protected journal without granting its read access to the application.
    console.log('NATIVE_MODULE_OPERATIONS=SUCCESS');
    console.log('PAY_NATIVE_WORKFLOW=NOT_VALIDATED');
    barrier();
  } finally {
    if(app) { await app.onApplicationPrepareShutdown(); await app.onApplicationShutdown(); }
    if(c) await c.dispose(); if(pg) await pg.destroy();
  }
}
if(require.main===module) {
  const timeout=setTimeout(()=>{
    fs.writeSync(2,'ISOLATED_RUNTIME_FAILED stage='+stage+' code=ETIMEDOUT\n');
    process.exit(124);
  },180000);
  main().then(()=>{clearTimeout(timeout);process.exit(0);},e=>{
    // Codes only: dependency errors may contain a connection URL.
    fs.writeSync(2,'ISOLATED_RUNTIME_FAILED stage='+stage+' code='+(/^[A-Z0-9_]{2,30}$/.test(e.code||'')?e.code:'ASSERTION_OR_LOAD')+'\n');
    fs.writeSync(2,'ISOLATED_RUNTIME_DETAIL='+JSON.stringify(safeFailureMessage(e))+'\n');
    process.exit(1);
  });
}
module.exports={barrier,verifyMedusaVersions,safeFailureMessage};
