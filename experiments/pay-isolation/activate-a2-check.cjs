'use strict';
const assert=require('node:assert/strict');
async function check(input) {
  let client;
  let stage='stripe-test-configuration';
  try {
    assert.ok(/^(sk|rk)_test_/.test(process.env.STRIPE_API_KEY||''));
    assert.ok((process.env.STRIPE_WEBHOOK_SECRET||'').startsWith('whsec_'));
    stage='application-url';
    const url=new URL(input.databaseUrl||process.env.DATABASE_URL);
    assert.equal(url.username,'mvdw_capture_app');assert.equal(url.hostname,'postgres');assert.equal(url.pathname,'/medusa');
    if(!input.preflight) {
      assert.equal(process.env.MVDW_PAY_PROTECTION_ENABLED,'true');
      assert.equal(process.env.STRIPE_CHECKOUT_ENVIRONMENT,'test');
      assert.equal(process.env.DATABASE_URL,url.toString());
    }
    stage='application-connection';
    const {Client}=require('pg');
    client=new Client({connectionString:url.toString(),application_name:'a2-activation-probe',connectionTimeoutMillis:5000});
    await client.connect();
    await client.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s';");
    stage='application-identity';
    const identity=(await client.query(`SELECT current_database() db,current_user usr,r.rolsuper,r.rolcreatedb,r.rolcreaterole,r.rolbypassrls,r.rolreplication,
      has_schema_privilege(current_user,'public','CREATE') ddl FROM pg_roles r WHERE r.rolname=current_user`)).rows[0];
    assert.deepEqual(identity,{db:'medusa',usr:'mvdw_capture_app',rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolbypassrls:false,rolreplication:false,ddl:false});
    stage='a2-tables';
    for(const table of ['reconciliation_checkout_receipt','reconciliation_refund_operation','reconciliation_stripe_refund','reconciliation_admin_refund'])await client.query('SELECT * FROM public.'+table+' LIMIT 0');
    stage='application-grants';
    const privileges=(await client.query(`SELECT c.relname,
      (has_table_privilege(current_user,c.oid,'SELECT') AND has_table_privilege(current_user,c.oid,'INSERT')
       AND has_table_privilege(current_user,c.oid,'UPDATE') AND has_table_privilege(current_user,c.oid,'DELETE')) dml,
      has_table_privilege(current_user,c.oid,'TRUNCATE') truncates,
      pg_get_userbyid(c.relowner) owner FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=ANY($1)`,[['cart','order','payment_collection','payment_session','cart_payment_collection','order_cart','order_payment_collection']])).rows;
    assert.equal(privileges.length,7);
    for(const row of privileges) {assert.equal(row.dml,true);assert.equal(row.truncates,false);assert.equal(row.owner,'mvdw_capture_owner');}
    await client.query('COMMIT');
    if(!input.preflight) {
      stage='backend-pool';
      const active=(await client.query("SELECT count(*)::int n FROM pg_stat_activity WHERE usename=current_user AND application_name IS DISTINCT FROM 'a2-activation-probe' AND datname=current_database()" )).rows[0].n;
      assert.ok(active>0,'Backend PostgreSQL connections absent');
      stage='health';
      await new Promise((resolve,reject)=>{
        const request=require('node:http').get('http://127.0.0.1:9000/health',response=>{
          response.resume();response.statusCode===200?resolve():reject(Error('HEALTH_NOT_READY'));
        });request.setTimeout(3000,()=>request.destroy(Error('HEALTH_TIMEOUT')));request.on('error',reject);
      });
    }
    if(input.verifyLoader) {
      assert.equal(input.preflight,false);
      stage='checkout-node16-loader';
      const compiler=require('ts-node').register({project:'/medusa/apps/backend/tsconfig.json',transpileOnly:true});
      const {POST}=require('/medusa/apps/backend/src/api/hooks/stripe-checkout/route.ts');
      const Stripe=require('stripe'),stripe=new Stripe(process.env.STRIPE_API_KEY);
      // Unsupported, fictional event: the protected module must load, but its
      // allowlist returns before Stripe reads, SQL or any financial workflow.
      const raw=JSON.stringify({id:'evt_a2_loader_probe',object:'event',type:'a2.loader_probe',livemode:false,data:{object:{}}});
      const signature=stripe.webhooks.generateTestHeaderString({payload:raw,secret:process.env.STRIPE_WEBHOOK_SECRET});
      const response={code:200,status(n){this.code=n;return this;},send(){return this;},sendStatus(n){this.code=n;return this;}};
      await POST({scope:{resolve(){throw Error('LOADER_PROBE_SCOPE_FORBIDDEN');}},body:JSON.parse(raw),rawBody:Buffer.from(raw),headers:{'stripe-signature':signature}},response);
      assert.equal(response.code,200);
      console.log('A2_CHECKOUT_NODE16_LOADER=SUCCESS');
      stage='checkout-cart-hook-loader';
      const ts=require('typescript'),fs=require('node:fs'),Module=require('node:module');
      const hookFile='/medusa/apps/backend/src/workflows/hooks/validate-complete-cart-inventory.ts';
      const ast=ts.createSourceFile(hookFile,fs.readFileSync(hookFile,'utf8'),ts.ScriptTarget.Latest,true);
      const bindings=[];
      function visit(node) {
        if(ts.isVariableDeclaration(node)&&node.initializer&&node.name.getText(ast).includes('validateProtectedCart'))bindings.push(node);
        ts.forEachChild(node,visit);
      }visit(ast);
      assert.equal(bindings.length,1);
      const probe=new Module(hookFile);probe.filename=hookFile;probe.paths=Module._nodeModulePaths('/medusa');
      probe._compile(compiler.compile('exports.probe=async()=>{const '+bindings[0].getText(ast)+';return typeof validateProtectedCart;}',hookFile),hookFile);
      assert.equal(await probe.exports.probe(),'function');
      console.log('A2_CHECKOUT_CART_HOOK_LOADER=SUCCESS');
    }
    console.log(input.preflight?'A2_ACTIVATION_PREFLIGHT=SUCCESS':'A2_ACTIVATION_RUNTIME=SUCCESS');
  } catch(error) {
    console.error('A2_ACTIVATION_CHECK=FAILED stage='+stage+' code='+(/^[A-Z0-9_]{2,40}$/.test(error.code||'')?error.code:'PRECONDITION_FAILED'));
    process.exitCode=1;
  } finally {if(client)await client.end();}
}
module.exports={check};
