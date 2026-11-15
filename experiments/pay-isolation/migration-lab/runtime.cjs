'use strict';
// Executed only in the disposable Docker namespace, with env -i.
const fs = require('node:fs');
const started = process.hrtime.bigint();
let stage = 'boot';
function checkpoint(next) {
  stage = next;
  // Synchronous stderr survives a killed docker exec and a busy import graph.
  // Only fixed stage names and monotonic timing; never library error messages.
  fs.writeSync(2, `R6410_RUNTIME stage=${stage} elapsed_ms=${Number((process.hrtime.bigint()-started)/1000000n)}\n`);
}
function reportFailure(error) {
  const codes = ['ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENOTFOUND','EACCES','EROFS','ENOENT',
    'MODULE_NOT_FOUND','ERR_DLOPEN_FAILED','3D000','28P01','28000','42501'];
  const code = codes.includes(error?.code) ? error.code : 'unspecified';
  fs.writeSync(2, `BLOQUE: runtime stage ${stage} failed; code=${code}; no automatic retry.\n`);
}
checkpoint('boot');
// Stop asynchronous waits inside Node before the unchanged 60s Docker CLI
// limit. Process termination closes its sockets; the owner then removes both
// identity-verified disposable containers, even on failure. A synchronous
// import still relies on the outer 60s limit and the last flushed checkpoint.
const deadline = setTimeout(() => { reportFailure({code:'ETIMEDOUT'}); process.exit(124); }, 55000);
const path = require('node:path');
const net = require('node:net');
const assert = require('node:assert/strict');
const migration = 'Migration20261104000000';
const modes = ['measure-dependencies', 'preflight', 'up', 'verify-up', 'down', 'verify-down'];
function need(ok, message) { if (!ok) throw Error(message); }
function measureDependencies(root='/lab/node_modules/') {
  // R6.4.10 checkpoints precede imports: 99 -> 52126 ms belongs to utils,
  // not modules-sdk. Profile that ONE cold import, never initialize Medusa.
  const Module = require('node:module');
  // The explicit root parameter also permits an offline installed-import test
  // on Windows. The disposable runtime always uses the fixed default root.
  const normalize = p => typeof p==='string' ? p.replaceAll('\\','/') : '';
  root=normalize(root);
  const entries = {
    'framework-utils':['@medusajs/framework/utils','@medusajs/framework/dist/utils/index.js'],
    utils:['@medusajs/utils','@medusajs/utils/dist/index.js'],
    sdk:['@medusajs/modules-sdk','@medusajs/modules-sdk/dist/index.js'],
    framework:['@medusajs/framework','@medusajs/framework/dist/index.js'],
    'medusa-loaders':[`${root}@medusajs/medusa/dist/loaders`,'@medusajs/medusa/dist/loaders/index.js']
  };
  for(const [entry,[request,relative]] of Object.entries(entries)) {
    need(normalize(fs.realpathSync(require.resolve(request)))===root+relative, 'Unexpected diagnostic entry path');
    fs.writeSync(2,`R6411_PATH entry=${entry} relative=${relative}\n`);
  }
  const original = {load:Module._load,resolve:Module._resolveFilename,compile:Module.prototype._compile,
    read:fs.readFileSync,realpath:fs.realpathSync};
  const clock = () => process.hrtime.bigint();
  const start = clock(), cpuStart = process.cpuUsage();
  const cacheStart = Object.keys(require.cache).length;
  const totals = {resolve:0n,read:0n,realpath:0n,compile_self:0n,loader:0n,guard:0n};
  const counts = {loads:0,resolves:0,reads:0,realpaths:0,compiled:0,refused:0};
  const frames = [];
  let last = start;
  function emit(state) {
    const now = clock(), cpu = process.cpuUsage(cpuStart);
    const ms = ns => Number(ns/1000000n);
    const fields = {elapsed_ms:ms(now-start),cpu_ms:Math.floor((cpu.user+cpu.system)/1000)};
    for(const [k,v] of Object.entries(totals)) fields[`${k}_ms`]=ms(v);
    Object.assign(fields,counts,{cache_modules:Math.max(0,Object.keys(require.cache).length-cacheStart)});
    fs.writeSync(2,`R6411_IMPORT state=${state} ${Object.entries(fields).map(([k,v])=>`${k}=${v}`).join(' ')}\n`);
    last=now;
  }
  function timed(kind,fn) {
    const parent=frames.at(-1), frame={start:clock(),children:0n};
    frames.push(frame);
    try { return fn(); }
    finally {
      const elapsed=clock()-frame.start;
      frames.pop();
      // Completed instrumented calls use exclusive time: child imports and
      // intercepted FS calls are subtracted from their parent. At a partial
      // checkpoint open frames are absent, so it is NOT a full wall-time sum.
      // Guard's original.realpath is charged to guard, not realpath. CPU is
      // transversal; native/internal Node IO is not independently intercepted.
      totals[kind]+=elapsed-frame.children;
      if(parent) parent.children+=elapsed;
      if(clock()-last>=2000000000n) emit('partial');
    }
  }
  function guard(filename) {
    return timed('guard',()=>{
      // Inspect canonical paths as well as lexical paths. Nested dependency
      // symlinks must never expose a workspace/business file to this probe.
      const inside=p=>p.startsWith(root)
        && !p.slice(root.length).split('/').some(s=>s==='..' || s==='@dtc')
        && /\.(?:[cm]?js|json|node)$/.test(p);
      if(!inside(normalize(filename)) || !inside(normalize(original.realpath(filename)))) {
        counts.refused++; throw Error('Diagnostic dependency path refused');
      }
      return filename;
    });
  }
  let state='failed';
  try {
    Module._load=function(...args) {
      counts.loads++;
      return timed('loader',()=>original.load.apply(this,args));
    };
    Module._resolveFilename=function(...args) {
      counts.resolves++;
      const resolved=timed('resolve',()=>original.resolve.apply(this,args));
      return Module.isBuiltin(resolved) ? resolved : guard(resolved);
    };
    Module.prototype._compile=function(...args) {
      counts.compiled++;
      return timed('compile_self',()=>original.compile.apply(this,args));
    };
    fs.readFileSync=function(filename,...args) {
      guard(filename); counts.reads++;
      return timed('read',()=>original.read.call(this,filename,...args));
    };
    fs.realpathSync=function(...args) {
      counts.realpaths++;
      return timed('realpath',()=>original.realpath.apply(this,args));
    };
    // Node also exposes the native variant on the function object.
    if(original.realpath.native) fs.realpathSync.native=function(...args) {
      counts.realpaths++;
      return timed('realpath',()=>original.realpath.native.apply(this,args));
    };
    emit('partial');
    require('@medusajs/framework/utils');
    state='complete';
  } finally {
    Module._load=original.load; Module._resolveFilename=original.resolve;
    Module.prototype._compile=original.compile;
    fs.readFileSync=original.read; fs.realpathSync=original.realpath;
    emit(state);
  }
}
async function reachable(host, port) {
  return new Promise(resolve => {
    const s = net.connect({ host, port });
    const finish = value => { s.destroy(); resolve(value); };
    s.once('connect', () => finish(true));
    s.once('error', () => finish(false));
    s.setTimeout(500, () => finish(false));
  });
}
async function main() {
  let container, pg, app;
  try {
  checkpoint('environment');
  const mode = process.argv[2];
  need(modes.includes(mode) && process.cwd() === '/lab/app', 'Unexpected runtime mode/directory');
  assert.deepEqual(fs.readdirSync('/lab/node_modules/@dtc'), [], 'Business workspace junction is not masked');
  const nodeVersion=process.versions.node.split('.').map(Number);
  need(nodeVersion[0]===22 && nodeVersion[1]>=12,'Node 22.12+ runtime required');
  const allowedEnv = ['PATH','HOME','NODE_ENV','DATABASE_URL','R649_NONCE','R649_DENY_IPS',
    'MEDUSA_DISABLE_TELEMETRY','MEDUSA_WORKER_MODE','DB_MIGRATION_CONCURRENCY'];
  need(Object.keys(process.env).every(k => allowedEnv.includes(k)), 'Unexpected inherited environment');
  need(/^[a-f0-9]{32}$/.test(process.env.R649_NONCE || ''), 'Missing disposable nonce');
  const url = new URL(process.env.DATABASE_URL);
  need(url.hostname === '127.0.0.1' && url.port === '5432' && url.username === 'r649_test'
    && url.pathname === `/r649_${process.env.R649_NONCE}` && /^[a-f0-9]{64}$/.test(url.password), 'Unexpected DB identity');
  const readonly = !['up','down'].includes(mode);
  need(url.searchParams.get('options') === (readonly ? '-c default_transaction_read_only=on' : '-c default_transaction_read_only=off'), 'Unexpected database connection options');
  need(JSON.stringify(fs.readdirSync('/sys/class/net')) === '["lo"]', 'Independent network barrier absent');
  need(fs.readFileSync('/proc/net/route','utf8').trim().split('\n').length === 1, 'Unexpected IPv4 route');
  // No non-loopback device exists, including for IPv6. No host routing or Docker DNS.
  checkpoint('network-positive');
  need(await reachable('127.0.0.1',5432), 'Disposable PostgreSQL loopback not reachable');
  const denied = JSON.parse(process.env.R649_DENY_IPS);
  need(Array.isArray(denied) && denied.length >= 2 && denied.every(ip => net.isIP(ip) === 4 && !ip.startsWith('127.')), 'Invalid negative probe targets');
  checkpoint('network-negative');
  for (const ip of denied) need(!await reachable(ip,5432), 'Forbidden network path reachable');
  console.log(JSON.stringify({network:'lo-only/no-routes',postgresPositive:true,deniedIPs:denied}));
  checkpoint('dependencies');
  const pkgRoot = name => {
    let dir=path.dirname(require.resolve(name));
    while(!fs.existsSync(path.join(dir,'package.json'))) {
      const parent=path.dirname(dir); need(parent!==dir,'Package root missing'); dir=parent;
    }
    return dir;
  };
  for (const p of ['medusa','framework','modules-sdk','utils','cli']) {
    const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot(`@medusajs/${p}`),'package.json')));
    need(pkg.version === '2.19.0', 'Unexpected Medusa version');
    need(fs.realpathSync(pkgRoot(`@medusajs/${p}`)).startsWith('/lab/node_modules/'), 'Dependency escaped read-only mount');
  }
  if(mode==='measure-dependencies') {
    checkpoint('dependencies-profile');
    measureDependencies();
    checkpoint('complete');
    console.log('REUSSI runtime measure-dependencies');
    return;
  }
  checkpoint('dependencies-utils');
  const utils = require('@medusajs/framework/utils');
  checkpoint('dependencies-sdk');
  const { ModulesDefinition, MedusaModule } = require('@medusajs/modules-sdk');
  checkpoint('dependencies-framework');
  const { MedusaAppLoader } = require('@medusajs/framework');
  checkpoint('dependencies-medusa-loaders');
  const { initializeContainer } = require(path.join(pkgRoot('@medusajs/medusa'),'dist/loaders'));
  const { pgConnectionLoader } = require('@medusajs/framework/database');
  checkpoint('initialize-container');
  // Same installed initialization path; separate its final DB step so a stalled
  // authenticated SELECT 1 cannot be mistaken for config/policy loading.
  container = await initializeContainer(process.cwd(), {skipDbConnection:true});
  checkpoint('postgres-connect');
  pg = await pgConnectionLoader();
  checkpoint('connection-contract');
  const cfg = container.resolve(utils.ContainerRegistrationKeys.CONFIG_MODULE);
  need(pg === container.resolve(utils.ContainerRegistrationKeys.PG_CONNECTION), 'Registered connection differs');
  need(cfg.projectConfig.databaseUrl === process.env.DATABASE_URL && cfg.plugins.length === 0, 'Unexpected project target/plugins');
  need(pg.client.config.connection.connectionString === process.env.DATABASE_URL, 'Pre-registered shared connection differs');
  const loader = new MedusaAppLoader();
  const merged = loader.mergeDefaultModules(cfg.modules);
  for (const key of Object.keys(ModulesDefinition)) need(merged[key] === false, 'Native module unexpectedly enabled');
  assert.deepEqual(Object.entries(merged).filter(([,v]) => v !== false).map(([k]) => k), ['r649Probe']);
  const shared = loader.prepareSharedResourcesAndDeps();
  need(shared.sharedResourcesConfig.database.clientUrl === process.env.DATABASE_URL, 'Shared resources target differs');
  const db = utils.ModulesSdkUtils.loadDatabaseConfig('r649Probe', { database: shared.sharedResourcesConfig.database });
  need(db.clientUrl === process.env.DATABASE_URL && !db.connection && !cfg.modules.r649Probe.options.database
    && !cfg.modules.r649Probe.options.manager && !cfg.modules.r649Probe.options.providers, 'Unexpected module override/manager/provider');
  const inventory = async () => (await pg.raw("select tablename from pg_tables where schemaname='public' order by tablename")).rows.map(r=>r.tablename);
  checkpoint('schema-inventory');
  const initial = await inventory();
  if (['preflight','up'].includes(mode)) assert.deepEqual(initial, [], 'Fresh database must have no public table/history');
  // Real partial module load, same SDK path as db:migrate, no runMigrations.
  checkpoint('partial-module-load');
  app = await loader.load({ migrationOnly:true, registerInContainer:false });
  checkpoint('module-contract');
  assert.deepEqual(Object.keys(app.modules), ['r649Probe']);
  assert.deepEqual(MedusaModule.getLoadedModules().map(m=>Object.keys(m)[0]), ['r649Probe']);
  assert.deepEqual(MedusaModule.getCustomLinks(), []);
  const resolution = MedusaModule.getModuleResolutions('r649Probe');
  need(resolution.resolutionPath === '/lab/app/probe/index.js', 'Unexpected loaded module path');
  const effective = utils.ModulesSdkUtils.loadDatabaseConfig('r649Probe', resolution.options);
  need(effective.clientUrl === process.env.DATABASE_URL && !effective.connection, 'Loaded module connection differs');
  assert.deepEqual(fs.readdirSync('/lab/app/probe/migrations'), [`${migration}.js`]);
  assert.deepEqual(await inventory(), initial, 'Preflight unexpectedly changed schema');
  const identity = (await pg.raw("select current_database() as db, current_user as usr, current_setting('transaction_read_only') as ro")).rows[0];
  need(identity.db === url.pathname.slice(1) && identity.usr === 'r649_test' && identity.ro === (readonly ? 'on' : 'off'), 'Actual PostgreSQL identity/read-only mismatch');
  console.log(JSON.stringify({mode,identity,modules:Object.keys(app.modules),moduleConnection:'shared -> r649Probe -> 127.0.0.1:5432/new-db',
    disabledNativeModules:Object.keys(ModulesDefinition).sort(),pending:['preflight','up'].includes(mode)?[migration]:[],tables:initial,
    providers:[],plugins:[],links:[],scripts:[]}));
  checkpoint(mode);
  if (mode === 'preflight') {
    // Inspect even non-table objects: this phase must perform no schema mutation.
    need((await pg.raw("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'")).rows[0].n === 0, 'Unexpected public function');
  } else if (mode === 'up') {
    // The installed db:migrate command implementation, not a SQL replay/mock.
    await require(path.join(pkgRoot('@medusajs/medusa'),'dist/commands/db/migrate')).default({
      directory:process.cwd(), skipScripts:true, skipLinks:true, skipSearch:true,
      allOrNothing:true, concurrency:1
    });
  } else if (mode === 'down') {
    assert.deepEqual(initial, ['mikro_orm_migrations','r649_migration_probe']);
    const names = (await pg.raw('select name from mikro_orm_migrations order by id')).rows.map(r=>r.name);
    assert.deepEqual(names,[migration]);
    // Installed db:rollback targets the one experimental module, no link sync/scripts.
    await require(path.join(pkgRoot('@medusajs/medusa'),'dist/commands/db/rollback')).default({
      directory:process.cwd(), modules:['r649Probe']
    });
  } else if (mode === 'verify-up') {
    assert.deepEqual(initial, ['mikro_orm_migrations','r649_migration_probe']);
    assert.deepEqual((await pg.raw('select id,marker from r649_migration_probe')).rows, [{id:1,marker:'medusa-native-r649'}]);
    assert.deepEqual((await pg.raw('select name from mikro_orm_migrations order by id')).rows.map(r=>r.name), [migration]);
  } else {
    assert.deepEqual(initial, ['mikro_orm_migrations']);
    assert.deepEqual((await pg.raw('select name from mikro_orm_migrations')).rows, []);
  }
  } catch(error) {
    reportFailure(error);
    throw error;
  } finally {
    let failed = false;
    const close = async (name, fn) => {
      checkpoint(name);
      try { await fn(); } catch(error) { reportFailure(error); failed = true; }
    };
    // migrationOnly returns app lifecycle hooks too. Do not skip them or leak
    // the shared pool on assertion/query failure. Attempt every owned cleanup.
    if(app) {
      await close('shutdown-prepare', () => app.onApplicationPrepareShutdown());
      await close('shutdown-modules', () => app.onApplicationShutdown());
    }
    if(container) await close('shutdown-container', () => container.dispose());
    if(pg) await close('shutdown-postgres', () => pg.destroy());
    if(failed) throw Error('Runtime shutdown failed');
  }
  checkpoint('complete');
  const mode = process.argv[2];
  console.log(`REUSSI runtime ${mode}`);
}
main().then(()=>{clearTimeout(deadline);process.exit(0);}).catch(()=>{clearTimeout(deadline);process.exit(1);});
