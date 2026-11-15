'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { openSession } = require('./capture-real.cjs');
const tables = ['cart','order','payment_collection','payment_session',
  'cart_payment_collection','order_cart','order_payment_collection'];
const migrationPath = path.join(__dirname, 'capture-durable.sql');

function setupSql(database) {
  assert.match(database, /^mvdw_schema_it_[a-f0-9]{8}$/);
  return `
    CREATE ROLE mvdw_capture_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    CREATE ROLE mvdw_capture_app LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    REVOKE ALL ON DATABASE "${database}" FROM PUBLIC;
    GRANT CONNECT ON DATABASE "${database}" TO mvdw_capture_app;
    GRANT CREATE ON DATABASE "${database}" TO mvdw_capture_owner;
    REVOKE CREATE ON SCHEMA public FROM PUBLIC;
    GRANT USAGE, CREATE ON SCHEMA public TO mvdw_capture_owner;
    GRANT USAGE ON SCHEMA public TO mvdw_capture_app;
    ${tables.map(table => `ALTER TABLE public."${table}" OWNER TO mvdw_capture_owner;
      REVOKE ALL ON public."${table}" FROM PUBLIC;
      GRANT SELECT, INSERT, UPDATE, DELETE ON public."${table}" TO mvdw_capture_app;`).join('\n')}
    DO $$ DECLARE sequence_name text; BEGIN
      sequence_name := pg_get_serial_sequence('public."order"','display_id');
      IF sequence_name IS NULL THEN RAISE EXCEPTION 'Expected Order sequence missing'; END IF;
      EXECUTE format('GRANT USAGE ON SEQUENCE %s TO mvdw_capture_app', sequence_name);
    END $$;
  `;
}

// Catch only the expected SQLSTATE. An operation unexpectedly allowed fails the test.
function denied(sql, state = '42501') {
  assert.ok(['42501','55000','23514'].includes(state));
  return `DO $$ BEGIN BEGIN ${sql}; RAISE EXCEPTION 'Expected refusal missing';
    EXCEPTION WHEN SQLSTATE '${state}' THEN NULL; END; END $$;`;
}

async function runRoles(target, connect = openSession) {
  const sessions = [];
  let phase = 'isolated target identity';
  async function session(user) {
    const connection = connect({ ...target, user });
    sessions.push(connection);
    assert.equal(await connection.query('SELECT current_database();'), target.db);
    return connection;
  }
  try {
    const admin = await session('mvdw_schema_test');
    const check = async (connection, condition) => assert.equal(await connection.query(`SELECT (${condition});`), 't', phase);
    phase = 'role separation and transactional candidate migration';
    for (const table of tables) await check(admin, `NOT EXISTS (SELECT 1 FROM public."${table}")`);
    await admin.query(`BEGIN; ${setupSql(target.db)} SET LOCAL ROLE mvdw_capture_owner;
      ${fs.readFileSync(migrationPath, 'utf8')} COMMIT;`);
    const app = await session('mvdw_capture_app');
    await check(app, "current_user='mvdw_capture_app' AND session_user='mvdw_capture_app'");
    await check(admin, "NOT pg_has_role('mvdw_capture_app','mvdw_capture_owner','MEMBER')");
    await check(admin, "(SELECT NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication AND NOT rolbypassrls FROM pg_roles WHERE rolname='mvdw_capture_app')");
    await check(admin, "(SELECT count(*) FROM pg_trigger WHERE tgname IN ('reconciliation_capture_rows','reconciliation_capture_truncate') AND tgenabled='A')=14");

    phase = 'normal DML and restricted journal';
    await app.query(`BEGIN;
      INSERT INTO public.cart(id,currency_code) VALUES ('lab_cart','eur');
      INSERT INTO public."order"(id,currency_code) VALUES ('lab_order','eur');
      INSERT INTO public.payment_collection(id,currency_code,amount,raw_amount) VALUES ('lab_pc','eur',100,'{"value":"100","precision":20}');
      INSERT INTO public.payment_session(id,currency_code,amount,raw_amount,provider_id,payment_collection_id) VALUES ('lab_ps','eur',100,'{"value":"100","precision":20}','manual','lab_pc');
      INSERT INTO public.cart_payment_collection(id,cart_id,payment_collection_id) VALUES ('lab_cp','lab_cart','lab_pc');
      INSERT INTO public.order_cart(id,order_id,cart_id) VALUES ('lab_oc','lab_order','lab_cart');
      INSERT INTO public.order_payment_collection(id,order_id,payment_collection_id) VALUES ('lab_op','lab_order','lab_pc');
      COMMIT;`);
    await check(admin, "(SELECT count(*) FROM reconciliation_capture.event WHERE operation='INSERT')=7");
    await check(admin, "NOT EXISTS (SELECT 1 FROM reconciliation_capture.event, LATERAL jsonb_object_keys(new_values) k WHERE k NOT IN ('id','status','provider_id','deleted_at','payment_collection_id','cart_id','order_id'))");
    for (const table of tables) await app.query(`UPDATE public."${table}" SET deleted_at=now(); UPDATE public."${table}" SET deleted_at=NULL;`);
    await check(admin, "(SELECT count(*) FROM reconciliation_capture.event WHERE operation='UPDATE')=14");

    phase = 'application cannot bypass capture';
    for (const table of tables) {
      await app.query(denied(`TRUNCATE public."${table}" CASCADE`));
      await app.query(denied(`ALTER TABLE public."${table}" DISABLE TRIGGER USER`));
      await app.query(denied(`DROP TRIGGER reconciliation_capture_rows ON public."${table}"`));
      await app.query(denied(`DROP TABLE public."${table}" CASCADE`));
    }
    for (const sql of [
      'SET ROLE mvdw_capture_owner', "SET session_replication_role='replica'",
      'ALTER ROLE mvdw_capture_app SUPERUSER',
      'CREATE TABLE public.capture_shadow(id text)', 'CREATE TEMP TABLE capture_shadow(id text)',
      'DELETE FROM reconciliation_capture.event', 'TRUNCATE reconciliation_capture.event',
      "INSERT INTO reconciliation_capture.event(entity,operation) VALUES ('cart','DELETE')",
      "UPDATE reconciliation_capture.event SET operation='DELETE'",
      'DROP SCHEMA reconciliation_capture CASCADE'
    ]) await app.query(denied(sql));

    phase = 'TRUNCATE trigger for an authorized administrator';
    for (const table of tables) {
      // CASCADE may include other Medusa tables. The administrator can access
      // those tables, so the refusal must come from our trigger (55000).
      await admin.query(denied(`TRUNCATE public."${table}" CASCADE`, '55000'));
    }
    await check(admin, '(SELECT count(*) FROM reconciliation_capture.event)=21');

    phase = 'journal failure, external-payment simulation and recovery';
    // This local value models an already confirmed external payment. No Stripe client.
    const payment = Object.freeze({ id: 'cs_lab_paid', status: 'paid' });
    await admin.query(`ALTER TABLE reconciliation_capture.event ADD CONSTRAINT lab_journal_failure
      CHECK (new_values->>'id' IS DISTINCT FROM 'lab_paid_order');`);
    const insertOrder = `INSERT INTO public."order"(id,currency_code) VALUES ('lab_paid_order','eur')`;
    await app.query(denied(insertOrder, '23514'));
    assert.equal(payment.status, 'paid');
    await check(admin, "NOT EXISTS (SELECT 1 FROM public.\"order\" WHERE id='lab_paid_order') AND NOT EXISTS (SELECT 1 FROM reconciliation_capture.event WHERE new_values->>'id'='lab_paid_order')");
    await admin.query('ALTER TABLE reconciliation_capture.event DROP CONSTRAINT lab_journal_failure;');
    // SQL retry illustration only. Native Medusa workflow idempotency remains unvalidated.
    await app.query(`${insertOrder} ON CONFLICT (id) DO NOTHING; ${insertOrder} ON CONFLICT (id) DO NOTHING;`);
    await check(admin, "(SELECT count(*) FROM public.\"order\" WHERE id='lab_paid_order')=1 AND (SELECT count(*) FROM reconciliation_capture.event WHERE new_values->>'id'='lab_paid_order')=1");

    phase = 'bulk DELETE remains fully journaled';
    const before = BigInt(await admin.query("SELECT count(*) FROM reconciliation_capture.event WHERE operation='DELETE';"));
    // One Order was added by the simulated recovery. The seven initial rows plus it.
    await app.query(`BEGIN; DELETE FROM public.order_cart; DELETE FROM public.order_payment_collection;
      DELETE FROM public.cart_payment_collection; DELETE FROM public.payment_collection;
      DELETE FROM public.cart; DELETE FROM public."order"; COMMIT;`);
    const after = BigInt(await admin.query("SELECT count(*) FROM reconciliation_capture.event WHERE operation='DELETE';"));
    assert.equal(after - before, 8n);
    for (const table of tables) await check(admin, `NOT EXISTS (SELECT 1 FROM public."${table}")`);

    phase = 'migration owner retains DDL capability';
    await admin.query(`BEGIN; SET LOCAL ROLE mvdw_capture_owner;
      ALTER TABLE public.cart ADD COLUMN capture_lab_probe integer;
      ALTER TABLE public.cart DROP COLUMN capture_lab_probe; ROLLBACK;`);
    await check(admin, "(SELECT count(*) FROM pg_trigger WHERE tgname IN ('reconciliation_capture_rows','reconciliation_capture_truncate') AND tgenabled='A')=14");
  } catch (error) {
    throw new Error(`Role laboratory failed: ${phase}`, { cause: error });
  } finally {
    const codes = [];
    for (const connection of sessions) codes.push(await connection.close());
    assert.ok(codes.every(code => code === 0), 'Role laboratory SQL session termination failed');
  }
  console.log('CAPTURE_ROLES_LAB=SUCCESS');
  console.log('PAY_NATIVE_WORKFLOW=NOT_VALIDATED');
}
module.exports = { setupSql, denied, runRoles };
if (require.main === module) {
  const target = JSON.parse(fs.readFileSync(0, 'utf8'));
  runRoles(target).catch(error => { console.log(error.message); process.exitCode = 1; });
}
