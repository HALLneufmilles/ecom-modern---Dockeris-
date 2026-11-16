'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {disposableChecks,checkLiveTmpfs}=require('./schema-copy.cjs');
const {setupSql}=require('./capture-roles.cjs');
const {openSession}=require('./capture-real.cjs');
let stage='audit';
function checkpoint(value) {stage=value;console.error(`MEDUSA_WORKER_STAGE=${stage}`);}
function runtimeDiagnostic(stderr) {
  const match=Buffer.from(stderr||'').toString().match(/^ISOLATED_RUNTIME_FAILED stage=([a-z0-9-]{1,40}) code=([A-Z0-9_]{2,30})\r?$/m);
  return match ? {stage:match[1],code:match[2]} : null;
}
function verify(c,t,image,id) {
  assert.equal(c.Id,id); assert.equal(c.Name,`/pay-medusa-${t.nonce}`);
  assert.equal(c.Config.Labels['mvdw.pay.runtime'],t.nonce);
  assert.equal(c.Image,image); assert.equal(c.Config.Image,image);
  const h=c.HostConfig;
  assert.equal(h.NetworkMode,`container:${t.id}`);
  assert.equal(h.Privileged,false); assert.equal(h.ReadonlyRootfs,true);
  assert.equal(c.Config.User,'1000:1000');
  assert.deepEqual(h.CapDrop,['ALL']); assert.equal((h.CapAdd||[]).length,0);
  assert.ok(h.SecurityOpt.includes('no-new-privileges'));
  assert.equal(Object.keys(h.PortBindings||{}).length,0); assert.equal(h.PublishAllPorts,false);
  for(const field of ['Binds','Devices','ExtraHosts']) assert.equal((h[field]||[]).length,0);
  assert.deepEqual(Object.keys(h.Tmpfs).sort(),['/lab/app','/tmp']);
  assert.ok(c.Mounts.every(m=>m.Type==='tmpfs' && ['/lab/app','/tmp'].includes(m.Destination)));
  assert.deepEqual(Object.keys(c.NetworkSettings.Networks||{}),[]);
  assert.deepEqual(c.Config.Entrypoint,['/usr/bin/env']);
  assert.deepEqual(c.Config.Cmd,['-i','PATH=/usr/local/bin:/usr/bin:/bin','node','-e','setInterval(()=>{},1000)']);
}
async function main(t) {
  const targeted=!!(t.compensationOnly || t.recoveryOnly || t.collectionOnly || t.guestOnly || t.guestAccessOnly || t.limitsOnly);
  assert.ok([t.compensationOnly,t.recoveryOnly,t.collectionOnly,t.guestOnly,t.guestAccessOnly,t.limitsOnly].filter(Boolean).length<=1);
  assert.ok(!t.guestViewOnly || t.guestAccessOnly);
  assert.ok(!t.guestExchangeOnly || (t.guestAccessOnly && !t.guestViewOnly));
  assert.ok(!t.guestStockOnly || t.guestOnly);
  checkpoint('dependency-image');
  const clean={}; for(const k of ['PATH','Path','SystemRoot','WINDIR','USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP']) if(process.env[k])clean[k]=process.env[k];
  function d(a,input,timeout=60000) {
    const r=spawnSync('docker',['--context',t.context,...a],{env:clean,input,timeout,maxBuffer:1024*1024,windowsHide:true});
    const diagnostic=runtimeDiagnostic(r.stderr);
    if(targeted && a.includes('/lab/app/runtime.cjs')) {
      for(const line of Buffer.from(r.stdout||'').toString().split(/\r?\n/)) {
        if(line.startsWith('A2_COMP_DIAG=') && line.length<5000) {
          try { JSON.parse(line.slice(13)); console.log(line); } catch {}
        }
      }
    }
    if (r.error || r.status!==0) {
      if(a.includes('/lab/app/runtime.cjs')) {
        const status=Number.isInteger(r.status)?String(r.status):'none';
        const signal=['SIGKILL','SIGTERM','SIGABRT'].includes(r.signal)?r.signal:'none';
        const failure=['ETIMEDOUT','ENOBUFS','EACCES','ENOENT'].includes(r.error?.code)?r.error.code:'none';
        console.log(`MEDUSA_RUNTIME_EXIT status=${status} signal=${signal} error=${failure}`);
      }
      const detail=Buffer.from(r.stderr||'').toString().split(/\r?\n/).find(line=>line.startsWith('ISOLATED_RUNTIME_DETAIL='));
      if(detail) {
        try {
          const text=JSON.parse(detail.slice('ISOLATED_RUNTIME_DETAIL='.length));
          if(typeof text==='string' && text.length<=800 && !/[\r\n]/.test(text))
            console.log('MEDUSA_RUNTIME_DETAIL='+JSON.stringify(text));
        } catch {}
      }
      if (diagnostic) stage=diagnostic.stage;
      const error=new Error('Isolated Docker operation failed');
      error.code=diagnostic?.code || r.error?.code || 'DOCKER_EXIT_FAILURE';
      throw error;
    }
    return Buffer.from(r.stdout||'').toString().trim();
  }
  function pgCheck() {
    assert.equal(d(['info','--format','{{.ID}}']),t.engine);
    const pg=JSON.parse(d(['inspect','--format','{{json .}}',t.id]));
    assert.ok(disposableChecks(pg,t).every(c=>c.pass));
    checkLiveTmpfs(d(['exec',t.id,'cat','/proc/self/mountinfo']));
  }
  pgCheck();
  const im=JSON.parse(d(['image','inspect','mvdw-a2-dependencies:local','--format','{{json .}}']));
  const source=JSON.parse(d(['image','inspect','ecom-modern-dockerise-medusa:latest','--format','{{json .}}']));
  const lockHash=crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname,'../../medusa/package-lock.json'))).digest('hex');
  assert.equal(im.Config.Labels['mvdw.a2.dependencies.source'],source.Id);
  assert.equal(im.Config.Labels['mvdw.a2.dependencies.lock'],lockHash);
  assert.equal(im.Config.Labels['mvdw.a2.dependencies.recipe'],crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,'dependencies.Dockerfile'))).digest('hex'));
  console.log('DEPENDENCY_IMAGE='+im.Id);
  assert.match(im.Id,/^sha256:[a-f0-9]{64}$/); assert.equal(im.Os,'linux');
  assert.equal(Object.keys(im.Config.Volumes||{}).length,0);
  assert.ok(im.Config.Env.every(e=>/^(PATH|NODE_VERSION|YARN_VERSION)=/.test(e)));
  const sources=Object.fromEntries(['medusa-isolated-runtime.cjs','medusa-isolated-config.cjs','pay02-native.cjs','pay01-compensation.cjs'].map(f=>[f,fs.readFileSync(path.join(__dirname,f),'utf8')]));
  let id,admin;
  const inspect=()=>{pgCheck();verify(JSON.parse(d(['inspect','--format','{{json .}}',id])),t,im.Id,id);};
  const exec=(code,input)=>d(['exec','-i','--user','0:0',id,'/usr/bin/env','-i','PATH=/usr/local/bin:/usr/bin:/bin','node','-e',code],input);
  try {
    checkpoint('runtime-creation');
    id=d(['create','--pull=never','--name',`pay-medusa-${t.nonce}`,'--label',`mvdw.pay.runtime=${t.nonce}`,
      '--network',`container:${t.id}`,'--read-only','--tmpfs','/lab/app:rw,size=8m,mode=755','--tmpfs','/tmp:rw,size=64m',
      '--user','1000:1000','--cap-drop','ALL','--security-opt','no-new-privileges',
      '--workdir','/lab','--entrypoint','/usr/bin/env',im.Id,'-i','PATH=/usr/local/bin:/usr/bin:/bin','node','-e','setInterval(()=>{},1000)']);
    assert.match(id,/^[a-f0-9]{64}$/); inspect(); d(['start',id]); inspect();
    const mounts=d(['exec',id,'cat','/proc/self/mountinfo']);
    for(const mount of ['/lab/app','/tmp']) assert.ok(mounts.split('\n').some(l=>l.split(' ')[4]===mount && l.includes(' - tmpfs ')));
    exec(`const fs=require('fs');const s=JSON.parse(fs.readFileSync(0,'utf8'));fs.writeFileSync('/lab/app/runtime.cjs',s['medusa-isolated-runtime.cjs']);fs.writeFileSync('/lab/app/medusa-config.js',s['medusa-isolated-config.cjs']);`,JSON.stringify(sources));
    const runtime=(mode,input)=>d(['exec','-i',id,'/usr/bin/env','-i','PATH=/usr/local/bin:/usr/bin:/bin','HOME=/tmp','NODE_ENV=production','MEDUSA_DISABLE_TELEMETRY=true','node','/lab/app/runtime.cjs',mode],input,190000);
    exec("require('fs').writeFileSync('/lab/app/pay02-native.cjs',require('fs').readFileSync(0))",sources['pay02-native.cjs']);
    exec("require('fs').writeFileSync('/lab/app/pay01-compensation.cjs',require('fs').readFileSync(0))",sources['pay01-compensation.cjs']);
    exec("const fs=require('fs');const result=require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}});fs.writeFileSync('/lab/app/refund-recovery.cjs',result.code)",
      fs.readFileSync(path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/refund-recovery.ts')));
    exec("const fs=require('fs');const result=require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}});fs.writeFileSync('/lab/app/cart-compensation.js',result.code.replace('require(\"./refund-recovery\")','require(\"./refund-recovery.cjs\")'))",
      fs.readFileSync(path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/cart-compensation.ts')));
    const backend=path.resolve(__dirname,'../../medusa/apps/backend/src');
    for(const [input,output] of [
      ['modules/stripe-reconciliation/cart-lock.ts','cart-lock.js'],
      ['modules/stripe-reconciliation/complete-cart.ts','complete-cart.js'],
      ['utils/cart-inventory-availability.ts','utils/cart-inventory-availability.js'],
      ['workflows/hooks/validate-complete-cart-inventory.ts','workflows/hooks/validate-complete-cart-inventory.js']
    ]) {
      exec(`const fs=require('fs'),path=require('path');const result=require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}});const target=${JSON.stringify('/lab/app/'+output)};fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,result.code)`,
        fs.readFileSync(path.join(backend,input)));
    }
    // Preserve production-relative imports for the operational entry-point test.
    for(const file of ['checkout-protection','checkout-confirmation','protected-checkout',
      'checkout-entry-guards','checkout-recovery','correlate-session','classify-session','medusa-reader','stripe-reader','payment-attempt','compensated-event']) {
      exec(`const fs=require('fs'),path=require('path');const target=${JSON.stringify('/lab/app/modules/stripe-reconciliation/'+file+'.js')};fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}}).code)`,
        (t.guestOnly || t.guestAccessOnly) && file==='protected-checkout'
          ? require('./guest-checkout-candidate.cjs').guestCandidate(fs.readFileSync(path.join(backend,'modules/stripe-reconciliation/'+file+'.ts'),'utf8'))
          : fs.readFileSync(path.join(backend,'modules/stripe-reconciliation/'+file+'.ts')));
    }
    for(const [file,target] of [['refund-recovery','refund-recovery.cjs'],['cart-lock','cart-lock.js'],
      ['cart-compensation','cart-compensation.js'],['complete-cart','complete-cart.js']]) {
      exec(`require('fs').writeFileSync(${JSON.stringify('/lab/app/modules/stripe-reconciliation/'+file+'.js')},${JSON.stringify("module.exports=require('../../"+target+"');")})`);
    }
    exec("require('fs').writeFileSync('/lab/app/pay01-workflow.cjs',require('fs').readFileSync(0))",fs.readFileSync(path.join(__dirname,'pay01-workflow.cjs')));
    exec("require('fs').writeFileSync('/lab/app/pay01-event-handler.cjs',require('fs').readFileSync(0))",fs.readFileSync(path.join(__dirname,'pay01-event-handler.cjs')));
    exec("require('fs').writeFileSync('/lab/app/pay01-signed-webhook.cjs',require('fs').readFileSync(0))",fs.readFileSync(path.join(__dirname,'pay01-signed-webhook.cjs')));
    // The route keeps its original directory so its lazy operational import
    // resolves exactly as it does in the backend.
    exec("const fs=require('fs');fs.mkdirSync('/lab/app/api/hooks/stripe-checkout',{recursive:true});fs.writeFileSync('/lab/app/api/hooks/stripe-checkout/route.js',require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}}).code);fs.writeFileSync('/lab/app/stripe-webhook.js',\"module.exports=require('./api/hooks/stripe-checkout/route.js')\")",
      fs.readFileSync(path.join(backend,'api/hooks/stripe-checkout/route.ts')));
    exec("const fs=require('fs');fs.mkdirSync('/lab/app/modules/stripe-checkout',{recursive:true});fs.writeFileSync('/lab/app/modules/stripe-checkout/service.js',require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}}).code);fs.writeFileSync('/lab/app/stripe-provider.js',\"module.exports=require('./modules/stripe-checkout/service.js')\")",
      fs.readFileSync(path.join(backend,'modules/stripe-checkout/service.ts')));
    exec("require('fs').writeFileSync('/lab/app/pay01-operational.cjs',require('fs').readFileSync(0))",
      fs.readFileSync(path.join(__dirname,'pay01-operational.cjs')));
    exec("require('fs').writeFileSync('/lab/app/pay-collection.cjs',require('fs').readFileSync(0))",fs.readFileSync(path.join(__dirname,'pay-collection.cjs')));
    for(const route of ['api/store/payment-collections/route','api/store/payment-collections/[id]/payment-sessions/route']) {
      exec(`const fs=require('fs'),path=require('path');const target=${JSON.stringify('/lab/app/'+route+'.js')};fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}}).code)`,fs.readFileSync(path.join(backend,route+'.ts')));
    }
    assert.equal(runtime('barrier'),'NETWORK_BARRIER=SUCCESS');
    console.log('NETWORK_BARRIER=SUCCESS');
    assert.equal(exec("const fs=require('fs'),c=require('crypto');console.log(c.createHash('sha256').update(fs.readFileSync('/lab/dependency-package-lock.json')).digest('hex'))"),lockHash);
    if(t.limitsOnly) {
      checkpoint('guest-limits');
      admin=openSession(t);
      assert.equal(await admin.query('SELECT current_database();'),t.db);
      const password=crypto.randomBytes(32).toString('hex'),pepper=crypto.randomBytes(32).toString('hex');
      const limits=require('./guest-exchange-limits.cjs');
      await admin.query(`CREATE ROLE mvdw_capture_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${password}';
        GRANT CONNECT ON DATABASE "${t.db}" TO mvdw_capture_app; ${limits.schema}
        GRANT USAGE ON SCHEMA public TO mvdw_capture_app;
        GRANT SELECT,INSERT,UPDATE ON public.a2_guest_exchange_limit TO mvdw_capture_app;`);
      if(t.channelOnly) {
        await admin.query(fs.readFileSync(path.join(backend,'modules/stripe-reconciliation/prepared-migrations/guest-internal-replay.sql'),'utf8')+' GRANT INSERT ON public.a2_guest_internal_nonce TO mvdw_capture_app; GRANT SELECT (nonce_hash) ON public.a2_guest_internal_nonce TO mvdw_capture_app;');
        const files={
          'guest-exchange-limits.cjs':path.join(backend,'modules/guest-order-access/exchange-limits.cjs'),
          'internal-auth.cjs':path.join(backend,'modules/guest-order-access/internal-auth.cjs'),
          'guest-internal-auth.cjs':path.join(backend,'modules/guest-order-access/internal-auth.cjs'),
          'internal-bridge.cjs':path.join(backend,'modules/guest-order-access/internal-bridge.cjs'),
          'guest-internal-client.cjs':path.resolve(__dirname,'../../guest-internal-client.cjs'),
          'guest-channel-runtime.cjs':path.join(__dirname,'guest-channel-runtime.cjs'),
        };
        for(const [file,source] of Object.entries(files))exec(`require('fs').writeFileSync(${JSON.stringify('/lab/app/'+file)},require('fs').readFileSync(0))`,fs.readFileSync(source));
        const secret=crypto.randomBytes(32).toString('hex');
        const result=d(['exec','-i',id,'/usr/bin/env','-i','PATH=/usr/local/bin:/usr/bin:/bin','HOME=/tmp','NODE_ENV=production','node','/lab/app/guest-channel-runtime.cjs'],JSON.stringify({db:t.db,password,pepper,secret}),60000);
        assert.ok(result.includes('GUEST_CHANNEL_POSTGRES=SUCCESS'));
        console.log('GUEST_CHANNEL_POSTGRES=SUCCESS');return;
      }
      for(const file of ['guest-exchange-limits.cjs','guest-limits-runtime.cjs']) {
        exec(`require('fs').writeFileSync(${JSON.stringify('/lab/app/'+file)},require('fs').readFileSync(0))`,fs.readFileSync(file==='guest-exchange-limits.cjs'?path.join(backend,'modules/guest-order-access/exchange-limits.cjs'):path.join(__dirname,file)));
      }
      const runLimits=phase=>d(['exec','-i',id,'/usr/bin/env','-i','PATH=/usr/local/bin:/usr/bin:/bin','HOME=/tmp','NODE_ENV=production','node','/lab/app/guest-limits-runtime.cjs'],JSON.stringify({db:t.db,password,pepper,phase}),60000);
      assert.ok(runLimits('initial').includes('GUEST_LIMITS_CONCURRENCY_AND_NAT=SUCCESS'));
      console.log('GUEST_LIMITS_CONCURRENCY_AND_NAT=SUCCESS');
      assert.ok(runLimits('restart').includes('GUEST_LIMITS_RESTART_EXPIRY_AND_FAIL_CLOSED=SUCCESS'));
      console.log('GUEST_LIMITS_RESTART_EXPIRY_AND_FAIL_CLOSED=SUCCESS');return;
    }
    checkpoint('role-laboratory');
    admin=openSession(t);
    assert.equal(await admin.query('SELECT current_database();'),t.db);
    const migrationPassword=crypto.randomBytes(32).toString('hex');
    await admin.query(`BEGIN; ${setupSql(t.db)}
      CREATE ROLE mvdw_capture_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '${migrationPassword}';
      GRANT CONNECT ON DATABASE "${t.db}" TO mvdw_capture_migrator;
      GRANT mvdw_capture_owner TO mvdw_capture_migrator;
      CREATE SCHEMA capture_migrations AUTHORIZATION mvdw_capture_owner;
      COMMIT;`);
    const prepared=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations');
    const files=['Migration20261107000000.js','capture-r63.sql','Migration20261108000000.js','refund-recovery.sql',
      'Migration20261110000000.js','stripe-refund-evidence.sql','Migration20261110010000.js','checkout-receipt.sql'];
    for (const file of files) {
      exec(`require('fs').writeFileSync(${JSON.stringify('/lab/app/'+file)},require('fs').readFileSync(0),{flag:'wx',mode:0o444})`,fs.readFileSync(path.join(prepared,file)));
    }
    inspect(); checkpoint('capture-migration');
    assert.ok(runtime('migrate',JSON.stringify({db:t.db,password:migrationPassword})).split(/\r?\n/).includes('CAPTURE_MIGRATION_AND_REPLAY=SUCCESS'));
    assert.equal(await admin.query("SELECT count(*) FROM pg_trigger WHERE tgname IN ('reconciliation_capture_rows','reconciliation_capture_truncate') AND tgenabled='A';"),'14');
    console.log('CAPTURE_MIGRATION_AND_REPLAY=SUCCESS');
    const password=crypto.randomBytes(32).toString('hex');
    await admin.query(`ALTER ROLE mvdw_capture_app PASSWORD '${password}'; GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO mvdw_capture_app; GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO mvdw_capture_app;`);
    assert.equal(await admin.query(`SELECT NOT pg_has_role('mvdw_capture_app','mvdw_capture_owner','MEMBER')
      AND NOT pg_has_role('mvdw_capture_app','mvdw_capture_migrator','MEMBER')
      AND NOT has_schema_privilege('mvdw_capture_app','capture_migrations','USAGE')
      AND NOT has_schema_privilege('mvdw_capture_app','reconciliation_capture','USAGE')
      AND NOT has_table_privilege('mvdw_capture_app','public.cart','TRUNCATE');`),'t');
    if(!targeted) {
    await admin.query("ALTER TABLE reconciliation_capture.event ADD CONSTRAINT native_failure CHECK (new_values->>'id' IS DISTINCT FROM 'cart_isolation_rejected' AND new_values->>'id' IS DISTINCT FROM 'order_pay01_rejected');");
    inspect();
    checkpoint('native-runtime');
    const output=runtime('native',JSON.stringify({db:t.db,password}));
    assert.ok(output.includes('NATIVE_MODULE_OPERATIONS=SUCCESS'));
    const count=await admin.query("SELECT count(DISTINCT entity) FROM reconciliation_capture.event WHERE operation='INSERT' AND entity IN ('cart','order','payment_collection','payment_session') AND new_values->>'id' NOT LIKE 'lab_%';");
    assert.equal(count,'4');
    assert.equal(await admin.query("SELECT count(*) FROM reconciliation_capture.event WHERE new_values->>'id'='cart_isolation_rejected';"),'0');
    await admin.query('CREATE TABLE public.a2_refund_provider_ledger (idempotency_key text PRIMARY KEY); GRANT SELECT,INSERT ON public.a2_refund_provider_ledger TO mvdw_capture_app;');
    await admin.query('GRANT SELECT,INSERT,UPDATE ON public.reconciliation_refund_operation TO mvdw_capture_app;');
    checkpoint('pay02-native');
    assert.ok(runtime('pay02-fail',JSON.stringify({db:t.db,password})).includes('PAY02_DURABLE_FAILURE=SUCCESS'));
    // A second Node process starts Medusa against the same disposable database.
    assert.ok(runtime('pay02-resume',JSON.stringify({db:t.db,password})).includes('PAY02_NATIVE_RESPONSE_LOSS_RECOVERY=SUCCESS'));
    console.log('PAY02_NATIVE_RESPONSE_LOSS_RECOVERY=SUCCESS');
    checkpoint('pay01-compensation');
    assert.ok(runtime('pay01-fail',JSON.stringify({db:t.db,password})).includes('PAY01_COMPENSATION_PENDING=SUCCESS'));
    assert.ok(runtime('pay01-resume',JSON.stringify({db:t.db,password})).includes('PAY01_COMPENSATION_POLICY=SUCCESS'));
    console.log('PAY01_COMPENSATION_POLICY=SUCCESS');
    await admin.query('CREATE TABLE a2_cart_workflow_fixture(phase text PRIMARY KEY,cart_id text NOT NULL,payment_id text NOT NULL); GRANT SELECT,INSERT ON a2_cart_workflow_fixture TO mvdw_capture_app;');
    checkpoint('pay01-workflow');
    const successOutput=runtime('workflow-success',JSON.stringify({db:t.db,password}));
    assert.ok(successOutput.includes('PAY01_COMPLETE_CART_UNIQUENESS=SUCCESS'));
    assert.ok(successOutput.includes('PAY01_SIMULATED_EVENT_ORCHESTRATION=SUCCESS'));
    assert.ok(successOutput.includes('PAY01_SIGNED_WEBHOOK_AND_PROVIDER=SUCCESS'));
    await admin.query("ALTER TABLE reconciliation_capture.event ADD CONSTRAINT a2_block_order CHECK (entity <> 'order') NOT VALID;");
    assert.ok(runtime('workflow-fail',JSON.stringify({db:t.db,password})).includes('PAY01_COMPLETE_CART_FAILURE=SUCCESS'));
    await admin.query('ALTER TABLE reconciliation_capture.event DROP CONSTRAINT a2_block_order;');
    assert.ok(runtime('workflow-resume',JSON.stringify({db:t.db,password})).includes('PAY01_COMPLETE_CART_COMPENSATED=SUCCESS'));
    console.log('PAY01_COMPLETE_CART_UNIQUENESS=SUCCESS\nPAY01_SIMULATED_EVENT_ORCHESTRATION=SUCCESS\nPAY01_SIGNED_WEBHOOK_AND_PROVIDER=SUCCESS\nPAY01_COMPLETE_CART_FAILURE=SUCCESS\nPAY01_COMPLETE_CART_COMPENSATED=SUCCESS');
    }
    await admin.query(`CREATE TABLE a2_stripe_session(id text PRIMARY KEY,payload jsonb NOT NULL);
      CREATE TABLE a2_stripe_refund(id text PRIMARY KEY,provider_key text UNIQUE NOT NULL,payment_intent text NOT NULL,amount bigint NOT NULL);
      CREATE TABLE a2_operational_fixture(phase text PRIMARY KEY,cart_id text NOT NULL,session_id text NOT NULL,stripe_session_id text NOT NULL);
      GRANT SELECT,INSERT,UPDATE,DELETE ON a2_stripe_session,a2_stripe_refund,a2_operational_fixture TO mvdw_capture_app;
      INSERT INTO payment_provider(id,is_enabled) VALUES ('pp_stripe-checkout_stripe-checkout',true) ON CONFLICT DO NOTHING;`);
    checkpoint('pay-checkout-operational');
    if(t.guestStockOnly) {
      exec("require('fs').writeFileSync('/lab/app/pay-guest-stock.cjs',require('fs').readFileSync(0))",fs.readFileSync(path.join(__dirname,'pay-guest-stock.cjs')));
      const guard=require('./guest-stock-guard.cjs').stockGuard(fs.readFileSync(path.resolve(__dirname,'../../server.js'),'utf8'));
      exec("require('fs').writeFileSync('/lab/app/stock-entry-guard.txt',require('fs').readFileSync(0))",guard);
      assert.ok(runtime('workflow-operational-success',JSON.stringify({db:t.db,password,guest:true,guestStock:true})).includes('PAY_GUEST_STOCK_AND_RESERVATION=SUCCESS'));
      console.log('PAY_GUEST_STOCK_AND_RESERVATION=SUCCESS');return;
    }
    if(t.guestAccessOnly) {
      const accessRoot=path.join(backend,'modules/guest-order-access');
      for(const file of ['service','models/guest-order-access','models/guest-order-session']) {
        const source=fs.readFileSync(path.join(accessRoot,file+'.ts'),'utf8');
        const candidate=file==='service'?require('./guest-access-candidate.cjs').accessCandidate(source):source;
        exec(`const fs=require('fs'),path=require('path');const target=${JSON.stringify('/lab/app/guest-access/'+file+'.js')};fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}}).code)`,candidate);
      }
      for(const file of ['financial-proof','first-access-prepared','first-access-store']) {
        exec(`require('fs').writeFileSync(${JSON.stringify('/lab/app/guest-access/'+file+'.cjs')},require('fs').readFileSync(0))`,fs.readFileSync(path.join(backend,'modules/guest-order-access/'+file+'.cjs')));
      }
      exec("require('fs').writeFileSync('/lab/app/pay-guest-access.cjs',require('fs').readFileSync(0))",fs.readFileSync(path.join(__dirname,'pay-guest-access.cjs')));
      let guestPepper;
      if(t.guestExchangeOnly) {
        guestPepper=crypto.randomBytes(32).toString('hex');
        await admin.query(require('./guest-exchange-limits.cjs').schema+' GRANT SELECT,INSERT,UPDATE ON public.a2_guest_exchange_limit TO mvdw_capture_app;');
        for(const file of ['guest-exchange-limits.cjs','guest-exchange-candidate.cjs','guest-exchange-http-candidate.cjs','guest-view-http-candidate.cjs','guest-fragment-candidate.cjs','pay-guest-exchange.cjs']) {
          exec(`require('fs').writeFileSync(${JSON.stringify('/lab/app/'+file)},require('fs').readFileSync(0))`,fs.readFileSync(file==='guest-exchange-limits.cjs'?path.join(backend,'modules/guest-order-access/exchange-limits.cjs'):path.join(__dirname,file)));
        }
      }
      if(t.guestViewOnly || t.guestExchangeOnly) {
        const view=require('./guest-view-candidate.cjs').viewCandidate(fs.readFileSync(path.join(backend,'api/guest-order-access.ts'),'utf8'));
        exec("const fs=require('fs');fs.writeFileSync('/lab/app/guest-view.js',require('/lab/node_modules/@swc/core').transformSync(fs.readFileSync(0,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}}).code)",view);
        exec("require('fs').writeFileSync('/lab/app/pay-guest-view.cjs',require('fs').readFileSync(0))",fs.readFileSync(path.join(__dirname,'pay-guest-view.cjs')));
      }
      const marker=t.guestExchangeOnly?'PAY_GUEST_HTTP_COOKIE_VIEW=SUCCESS':t.guestViewOnly?'PAY_GUEST_INTERNAL_VIEW=SUCCESS':'PAY_GUEST_ACCESS_ELIGIBILITY=SUCCESS';
      assert.ok(runtime('workflow-operational-success',JSON.stringify({db:t.db,password,guest:true,guestAccess:true,guestView:!!t.guestViewOnly,guestExchange:!!t.guestExchangeOnly,pepper:guestPepper})).includes(marker));
      console.log(marker);return;
    }
    if(t.guestOnly) {
      assert.ok(runtime('workflow-operational-success',JSON.stringify({db:t.db,password,guest:true})).includes('PAY_CHECKOUT_OPERATIONAL_SUCCESS=SUCCESS'));
      console.log('PAY_GUEST_ORDER_AND_UNIQUENESS=SUCCESS');
      await admin.query("ALTER TABLE reconciliation_capture.event ADD CONSTRAINT a2_block_guest_order CHECK (entity <> 'order') NOT VALID;");
      assert.ok(runtime('workflow-operational-fail',JSON.stringify({db:t.db,password,guest:true,compensationDiagnostic:true})).includes('PAY_CHECKOUT_OPERATIONAL_FAILURE_PERSISTED=SUCCESS'));
      await admin.query('ALTER TABLE reconciliation_capture.event DROP CONSTRAINT a2_block_guest_order;');
      assert.ok(runtime('workflow-operational-resume',JSON.stringify({db:t.db,password,guest:true,compensationDiagnostic:true})).includes('PAY_CHECKOUT_OPERATIONAL_RECOVERY=SUCCESS'));
      console.log('PAY_GUEST_COMPENSATION_RECOVERY=SUCCESS');return;
    }
    if(t.collectionOnly) {
      await admin.query("ALTER TABLE reconciliation_capture.event ADD CONSTRAINT a2_block_collection_order CHECK (entity <> 'order') NOT VALID;");
      assert.ok(runtime('workflow-collection-fail',JSON.stringify({db:t.db,password})).includes('PAY_COLLECTION_COMPENSATED_FIXTURE=SUCCESS'));
      console.log('PAY_COLLECTION_COMPENSATED_FIXTURE=SUCCESS');
      await admin.query('ALTER TABLE reconciliation_capture.event DROP CONSTRAINT a2_block_collection_order;');
      assert.ok(runtime('workflow-collection-retry',JSON.stringify({db:t.db,password})).includes('PAY_COLLECTION_RETRY_ISOLATION=SUCCESS'));
      console.log('PAY_COLLECTION_RETRY_ISOLATION=SUCCESS');return;
    }
    if(!targeted) assert.ok(runtime('workflow-operational-success',JSON.stringify({db:t.db,password})).includes('PAY_CHECKOUT_OPERATIONAL_SUCCESS=SUCCESS'));
    await admin.query("ALTER TABLE reconciliation_capture.event ADD CONSTRAINT a2_block_operational_order CHECK (entity <> 'order') NOT VALID;");
    // A fresh database needs a real persisted lost-response state before restart.
    assert.ok(runtime('workflow-operational-fail',JSON.stringify({db:t.db,password,compensationDiagnostic:targeted})).includes('PAY_CHECKOUT_OPERATIONAL_FAILURE_PERSISTED=SUCCESS'));
    if(t.compensationOnly) {console.log('PAY_COMPENSATION_TARGETED=SUCCESS');return;}
    await admin.query('ALTER TABLE reconciliation_capture.event DROP CONSTRAINT a2_block_operational_order;');
    assert.ok(runtime('workflow-operational-resume',JSON.stringify({db:t.db,password,compensationDiagnostic:targeted})).includes('PAY_CHECKOUT_OPERATIONAL_RECOVERY=SUCCESS'));
    if(t.recoveryOnly) {console.log('PAY_CHECKOUT_OPERATIONAL_RECOVERY=SUCCESS');return;}
    console.log('PAY_CHECKOUT_OPERATIONAL_SUCCESS=SUCCESS\nPAY_CHECKOUT_OPERATIONAL_FAILURE_PERSISTED=SUCCESS\nPAY_CHECKOUT_OPERATIONAL_RECOVERY=SUCCESS');
    console.log('MEDUSA_ISOLATED=SUCCESS\nNATIVE_MODULE_OPERATIONS=SUCCESS\nPAY_NATIVE_WORKFLOW=NOT_VALIDATED');
  } finally {
    const errors=[];
    try { if(admin)assert.equal(await admin.close(),0); } catch {errors.push('SQL session close failed');}
    try {
      if(id && /^[a-f0-9]{64}$/.test(id)) {
        inspect(); d(['rm','--force',id]);
        assert.equal(d(['ps','--all','--no-trunc','--filter',`id=${id}`,'--format','{{.ID}}']),'');
        console.log('Disposable Medusa removal verified.');
      } else errors.push(`Medusa creation unconfirmed; inspect only pay-medusa-${t.nonce}, label mvdw.pay.runtime=${t.nonce}`);
    } catch {errors.push(`Medusa removal NOT verified: ID ${id}, name pay-medusa-${t.nonce}`);}
    if(errors.length)throw Error(errors.join('; '));
  }
}
module.exports={verify,runtimeDiagnostic};
if(require.main===module) main(JSON.parse(fs.readFileSync(0,'utf8'))).catch(e=>{
  fs.writeSync(2,`MEDUSA_WORKER_FAILED stage=${stage} code=${/^[A-Z0-9_]{1,40}$/.test(e.code||'')?e.code:'UNCLASSIFIED'}\n`);
  process.exitCode=1;
});
