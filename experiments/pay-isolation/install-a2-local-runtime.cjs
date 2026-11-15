'use strict';
// Explicit local installer. Invoked inside the existing backend, never at startup.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const migrations=['Migration20261107000000','Migration20261108000000','Migration20261110000000','Migration20261110010000'];
const tables=['cart','order','payment_collection','payment_session','cart_payment_collection','order_cart','order_payment_collection'];
async function install(input) {
  let phase='identity',admin,orm,folder;
  let provisioned=false;
  try {
    assert.match(input.nonce,/^[a-f0-9]{32}$/);
    for(const key of ['appPassword','migrationPassword'])assert.match(input[key],/^[a-f0-9]{64}$/);
    const url=new URL(process.env.DATABASE_URL);
    assert.equal(url.hostname,'postgres');assert.equal(url.pathname,'/medusa');assert.equal(url.username,'medusa');
    const {Client}=require('pg');
    admin=new Client({connectionString:url.toString(),application_name:'a2-explicit-local-install',
      connectionTimeoutMillis:5000,statement_timeout:15000,lock_timeout:3000});
    await admin.connect();
    const identity=(await admin.query('SELECT current_database() db,session_user login')).rows[0];
    assert.deepEqual(identity,{db:'medusa',login:'medusa'});
    const history=(await admin.query('SELECT name FROM public.mikro_orm_migrations ORDER BY name')).rows.map(r=>r.name);
    assert.equal(history.length,184);
    assert.equal(crypto.createHash('sha256').update(JSON.stringify(history)).digest('hex'),input.historyHash);
    assert.match(input.systemIdentifier,/^[0-9]{10,24}$/);
    assert.equal(String((await admin.query('SELECT system_identifier FROM pg_control_system()')).rows[0].system_identifier),input.systemIdentifier);
    assert.equal((await admin.query("SELECT count(*)::int n FROM pg_roles WHERE rolname IN ('mvdw_capture_owner','mvdw_capture_app','mvdw_capture_migrator')")).rows[0].n,0);
    assert.equal((await admin.query("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1) AND pg_get_userbyid(c.relowner)='medusa'",[tables])).rows[0].n,7);
    assert.equal((await admin.query("SELECT count(*)::int n FROM pg_namespace WHERE nspname IN ('capture_migrations','reconciliation_capture')")).rows[0].n,0);
    for(const name of ['reconciliation_refund_operation','reconciliation_stripe_refund','reconciliation_admin_refund','reconciliation_checkout_receipt']) {
      assert.equal((await admin.query('SELECT to_regclass($1) r',['public.'+name])).rows[0].r,null);
    }
    phase='assets';
    assert.equal(Object.keys(input.assets).length,8);
    folder='/tmp/a2-install-'+input.nonce;
    fs.mkdirSync(folder,{mode:0o700});
    for(const [name,asset]of Object.entries(input.assets)) {
      assert.ok([...migrations.map(n=>n+'.js'),'capture-r63.sql','refund-recovery.sql','stripe-refund-evidence.sql','checkout-receipt.sql'].includes(name));
      const content=Buffer.from(asset.base64,'base64');
      assert.equal(crypto.createHash('sha256').update(content).digest('hex'),asset.sha256);
      fs.writeFileSync(path.join(folder,name),content,{flag:'wx',mode:0o600});
    }
    const Module=require('node:module');
    const classes=migrations.map(name=>{
      const file=path.join(folder,name+'.js');
      const loaded=new Module(file,module);loaded.filename=file;
      loaded.paths=Module._nodeModulePaths('/medusa');
      loaded._compile(fs.readFileSync(file,'utf8'),file);
      return loaded.exports[name];
    });
    assert.deepEqual(classes.map(c=>c.name),migrations);
    phase='roles-and-ownership';
    await admin.query('BEGIN');
    try {
      await admin.query(`CREATE ROLE mvdw_capture_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
        CREATE ROLE mvdw_capture_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${input.appPassword}';
        CREATE ROLE mvdw_capture_migrator LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${input.migrationPassword}';
        GRANT mvdw_capture_owner TO mvdw_capture_migrator;
        GRANT CONNECT ON DATABASE medusa TO mvdw_capture_app,mvdw_capture_migrator;
        GRANT CREATE ON DATABASE medusa TO mvdw_capture_owner;
        REVOKE CREATE ON SCHEMA public FROM PUBLIC;
        GRANT USAGE,CREATE ON SCHEMA public TO mvdw_capture_owner;
        GRANT USAGE ON SCHEMA public TO mvdw_capture_app;
        CREATE SCHEMA capture_migrations AUTHORIZATION mvdw_capture_owner;`);
      for(const table of tables)await admin.query(`ALTER TABLE public."${table}" OWNER TO mvdw_capture_owner; REVOKE ALL ON public."${table}" FROM PUBLIC;`);
      await admin.query('COMMIT');provisioned=true;
    } catch(e){await admin.query('ROLLBACK');throw e;}
    console.log('A2_LOCAL_ROLES_AND_OWNERSHIP=SUCCESS');
    phase='four-explicit-migrations';
    const {MikroORM}=require('@medusajs/framework/mikro-orm/postgresql');
    const {Migrator}=require('@medusajs/framework/mikro-orm/migrations');
    orm=await MikroORM.init({
      clientUrl:`postgresql://mvdw_capture_migrator:${input.migrationPassword}@postgres:5432/medusa`,
      driverOptions:{connection:{options:'-c role=mvdw_capture_owner -c statement_timeout=15000 -c lock_timeout=3000'}},
      discovery:{warnWhenNoEntities:false},entities:[],extensions:[Migrator],
      migrations:{migrationsList:classes,tableName:'capture_migrations.history',snapshot:false,
        transactional:true,allOrNothing:true,disableForeignKeys:false},debug:false,logger:()=>{}
    });
    assert.deepEqual((await orm.em.getConnection().execute('SELECT current_database() db,session_user login,current_user owner'))[0],
      {db:'medusa',login:'mvdw_capture_migrator',owner:'mvdw_capture_owner'});
    assert.deepEqual((await orm.getMigrator().getPendingMigrations()).map(m=>m.name),migrations);
    await orm.getMigrator().up();
    assert.deepEqual((await orm.getMigrator().getExecutedMigrations()).map(m=>m.name),migrations);
    console.log('A2_LOCAL_FOUR_MIGRATIONS=SUCCESS');
    phase='application-grants';
    await admin.query('BEGIN');
    try {
      // Historical migration registries remain readable, never app-writable.
      const relations=(await admin.query("SELECT tablename FROM pg_tables WHERE schemaname='public'")).rows;
      for(const {tablename}of relations) {
        const quoted='"'+tablename.replaceAll('"','""')+'"';
        const rights=['mikro_orm_migrations','link_module_migrations','script_migrations'].includes(tablename)?'SELECT':'SELECT,INSERT,UPDATE,DELETE';
        await admin.query(`GRANT ${rights} ON public.${quoted} TO mvdw_capture_app`);
      }
      await admin.query('GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO mvdw_capture_app');
      assert.equal((await admin.query("SELECT count(*)::int n FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY($1) AND t.tgname IN ('reconciliation_capture_rows','reconciliation_capture_truncate') AND t.tgenabled='A'",[tables])).rows[0].n,14);
      assert.deepEqual((await admin.query('SELECT name FROM public.mikro_orm_migrations ORDER BY name')).rows.map(r=>r.name),history);
      assert.equal((await admin.query("SELECT pg_has_role('mvdw_capture_app','mvdw_capture_owner','MEMBER') OR pg_has_role('mvdw_capture_app','mvdw_capture_migrator','MEMBER') bad")).rows[0].bad,false);
      for(const table of tables) assert.equal((await admin.query("SELECT has_table_privilege('mvdw_capture_app',$1,'TRUNCATE') bad",['public.'+table])).rows[0].bad,false);
      await admin.query('COMMIT');
    } catch(e){await admin.query('ROLLBACK');throw e;}
    console.log('A2_LOCAL_APPLICATION_GRANTS=SUCCESS');
    console.log('A2_LOCAL_HISTORICAL_MIGRATIONS_UNCHANGED=SUCCESS');
    console.log('A2_LOCAL_ACTIVATION=NOT_ACTIVATED');
  } catch(e) {
    // Never emit raw SQL, connection URLs or credentials from driver errors.
    const code=/^[A-Z0-9_]{2,40}$/.test(e.code||'')?e.code:'VALIDATION_FAILED';
    console.error(`A2_LOCAL_INSTALL_FAILED phase=${phase} code=${code} rolesCommitted=${provisioned}`);
    process.exitCode=1;
  } finally {
    if(orm)await orm.close(true);
    if(admin)await admin.end();
    if(folder) {assert.match(folder,/^\/tmp\/a2-install-[a-f0-9]{32}$/);fs.rmSync(folder,{recursive:true,force:true});}
  }
}
module.exports={install,migrations,tables};
