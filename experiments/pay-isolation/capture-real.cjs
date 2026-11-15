'use strict';
// Experimental SQL tests only. Invoked after schema-copy has verified the restore.
const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const { disposableChecks, checkLiveTmpfs } = require('./schema-copy.cjs');
const captureFile = path.resolve(__dirname, '../../medusa/apps/backend/src/modules/stripe-reconciliation/__tests__/capture-poc.sql');

function captureSql() {
  const sql = fs.readFileSync(captureFile, 'utf8');
  const marker = 'CREATE TABLE capture_journal (';
  assert.equal(sql.split(marker).length, 2, 'Capture installation boundary changed');
  return sql.slice(sql.indexOf(marker));
}

function openSession(target) {
  const user = target.user || 'mvdw_schema_test';
  assert.ok(['mvdw_schema_test', 'mvdw_capture_app'].includes(user), 'Unexpected laboratory SQL user');
  assert.match(target.id, /^[a-f0-9]{64}$/);
  assert.match(target.db, /^mvdw_schema_it_[a-f0-9]{8}$/);
  assert.match(target.context, /^[\w.-]+$/);
  const inspect = spawnSync('docker', ['--context', target.context, 'inspect', '--format', '{{json .}}', target.id], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(inspect.status, 0, 'Target inspection failed');
  assert.ok(disposableChecks(JSON.parse(inspect.stdout), target).every(check => check.pass), 'Target identity changed');
  const mounts = spawnSync('docker', ['--context', target.context, 'exec', target.id, '/bin/cat', '/proc/self/mountinfo'], { encoding: 'utf8', timeout: 10000, windowsHide: true });
  assert.equal(mounts.status, 0, 'Live mount inspection failed');
  checkLiveTmpfs(mounts.stdout);
  // Socket inside the already verified, networkless container. No host DB connection.
  const child = spawn('docker', ['--context', target.context, 'exec', '-i', target.id,
    'env', '-i', 'PATH=/usr/local/bin:/usr/bin:/bin',
    'PGOPTIONS=-c search_path=public,pg_catalog -c statement_timeout=10000 -c lock_timeout=3000 -c idle_in_transaction_session_timeout=15000',
    'psql', '-X', '-qAt', '-w', '-h', '/var/run/postgresql', '-U', user, '-d', target.db, '-v', 'ON_ERROR_STOP=1'], { windowsHide: true });
  let buffer = '', pending, failed;
  child.stderr.on('data', () => {}); // Never print server payloads or credentials.
  function fail() {
    failed = new Error('Disposable SQL session failed');
    if (pending) { clearTimeout(pending.timer); pending.reject(failed); pending = undefined; }
  }
  child.on('error', fail);
  child.stdin.on('error', fail);
  const closed = new Promise(resolve => child.on('close', code => { fail(); resolve(code); }));
  child.stdout.on('data', chunk => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      if (!pending) continue;
      if (line === pending.marker) {
        clearTimeout(pending.timer);
        pending.resolve(pending.lines.join('\n'));
        pending = undefined;
      } else if (line) pending.lines.push(line);
    }
  });
  return {
    query(sql) {
      if (failed) return Promise.reject(failed);
      assert.equal(pending, undefined, 'Concurrent use of one SQL session');
      return new Promise((resolve, reject) => {
        const marker = randomUUID();
        const timer = setTimeout(() => { fail(); child.kill(); }, 12000);
        pending = { marker, lines: [], resolve, reject, timer };
        child.stdin.write(sql + '\n\\echo ' + marker + '\n', error => { if (error) fail(); });
      });
    },
    async close() {
      child.stdin.end();
      const timer = setTimeout(() => child.kill(), 2000);
      try { return await closed; } finally { clearTimeout(timer); }
    }
  };
}

async function runCapture(target, connect = openSession) {
  const sessions = [];
  async function session() {
    const s = connect(target);
    sessions.push(s);
    assert.equal(await s.query('SELECT current_database();'), target.db);
    return s;
  }
  let scenario = 'installation';
  try {
    const db = await session();
    const query = sql => db.query(sql);
    const check = async expression => assert.equal(await query(`SELECT (${expression});`), 't', scenario);
    const reset = () => query('TRUNCATE capture_journal RESTART IDENTITY;');
    const cart = id => `INSERT INTO cart(id,currency_code) VALUES ('${id}','eur');`;
    const pc = id => `INSERT INTO payment_collection(id,currency_code,amount,raw_amount) VALUES ('${id}','eur',100,'{"value":"100","precision":20}');`;
    await check(`NOT EXISTS (SELECT 1 FROM cart) AND NOT EXISTS (SELECT 1 FROM payment_collection) AND NOT EXISTS (SELECT 1 FROM payment_session) AND NOT EXISTS (SELECT 1 FROM "order") AND NOT EXISTS (SELECT 1 FROM cart_payment_collection) AND NOT EXISTS (SELECT 1 FROM order_cart) AND NOT EXISTS (SELECT 1 FROM order_payment_collection)`);
    await query('BEGIN;\n' + captureSql() + '\nCOMMIT;');

    scenario = 'commit and rollback';
    await query('BEGIN; ' + cart('rollback') + ' ROLLBACK;');
    await check("NOT EXISTS (SELECT 1 FROM cart WHERE id='rollback') AND NOT EXISTS (SELECT 1 FROM capture_journal)");
    await query(cart('committed'));
    await check("(SELECT count(*) FROM capture_journal WHERE new_values->>'id'='committed')=1");

    scenario = 'update, soft delete, restore, physical delete and whitelist';
    await reset();
    await query(pc('lifecycle') + "UPDATE payment_collection SET status='authorized',deleted_at=now() WHERE id='lifecycle'; UPDATE payment_collection SET deleted_at=NULL WHERE id='lifecycle'; DELETE FROM payment_collection WHERE id='lifecycle';");
    await check("(SELECT array_agg(operation ORDER BY id) FROM capture_journal)=ARRAY['INSERT','UPDATE','UPDATE','DELETE']");
    await check("(SELECT old_values->>'status'='not_paid' AND new_values->>'status'='authorized' AND new_values->>'deleted_at' IS NOT NULL FROM capture_journal WHERE id=2)");
    await check("(SELECT new_values->>'deleted_at' IS NULL FROM capture_journal WHERE id=3)");
    await check("NOT EXISTS (SELECT 1 FROM capture_journal, LATERAL jsonb_object_keys(COALESCE(new_values,old_values)) k WHERE k NOT IN ('id','status','provider_id','deleted_at','payment_collection_id','cart_id','order_id'))");

    scenario = 'real links and cascade';
    await reset();
    await query(cart('c1') + cart('c2') + pc('pc') + `INSERT INTO "order"(id,currency_code) VALUES ('o','eur');
      INSERT INTO payment_session(id,currency_code,amount,raw_amount,provider_id,payment_collection_id) VALUES ('s','eur',100,'{"value":"100","precision":20}','manual','pc');
      INSERT INTO cart_payment_collection(id,cart_id,payment_collection_id) VALUES ('cp','c1','pc');
      INSERT INTO order_cart(id,order_id,cart_id) VALUES ('oc','o','c1');
      INSERT INTO order_payment_collection(id,order_id,payment_collection_id) VALUES ('op','o','pc');
      UPDATE order_cart SET cart_id='c2' WHERE id='oc'; DELETE FROM order_cart WHERE id='oc';
      DELETE FROM payment_collection WHERE id='pc';`);
    await check("EXISTS (SELECT 1 FROM capture_journal WHERE entity='order_cart' AND operation='UPDATE' AND old_values->>'cart_id'='c1' AND new_values->>'cart_id'='c2')");
    await check("(SELECT count(*) FROM capture_journal WHERE entity='payment_session' AND operation='DELETE')=1");
    await check("EXISTS (SELECT 1 FROM cart_payment_collection WHERE id='cp') AND EXISTS (SELECT 1 FROM order_payment_collection WHERE id='op')");
    await query("DELETE FROM cart_payment_collection WHERE id='cp'; DELETE FROM order_payment_collection WHERE id='op';");
    await check("(SELECT count(*) FROM capture_journal WHERE operation='DELETE' AND entity IN ('order_cart','payment_session','cart_payment_collection','order_payment_collection'))=4");

    scenario = 'allocation order differs from commit order';
    await reset();
    const concurrent = await session();
    await concurrent.query('BEGIN; ' + cart('late'));
    await query(cart('early'));
    await check("NOT EXISTS (SELECT 1 FROM capture_journal WHERE new_values->>'id'='late')");
    await concurrent.query('COMMIT;');
    await check("(SELECT id FROM capture_journal WHERE new_values->>'id'='late') < (SELECT id FROM capture_journal WHERE new_values->>'id'='early')");
    await check("NOT EXISTS (SELECT 1 FROM capture_journal WHERE id > (SELECT id FROM capture_journal WHERE new_values->>'id'='early'))");

    scenario = 'interrupted acknowledgement and idempotent replay';
    await reset();
    await query("CREATE TABLE replay_seen_poc(event_id bigint PRIMARY KEY);" + cart('replay'));
    const replay = "INSERT INTO replay_seen_poc SELECT id FROM capture_journal ON CONFLICT DO NOTHING;";
    await query('BEGIN; ' + replay + ' ROLLBACK;');
    await check('NOT EXISTS (SELECT 1 FROM replay_seen_poc)');
    await query(replay + replay);
    await check('(SELECT count(*) FROM replay_seen_poc)=1');

    scenario = 'repeatable snapshot and concurrent insert/delete';
    await reset();
    await concurrent.query('BEGIN ISOLATION LEVEL REPEATABLE READ;');
    const before = await concurrent.query('SELECT count(*) FROM cart;');
    await query(cart('ephemeral'));
    assert.equal(await concurrent.query('SELECT count(*) FROM cart;'), before);
    await query("DELETE FROM cart WHERE id='ephemeral';");
    assert.equal(await concurrent.query('SELECT count(*) FROM cart;'), before);
    await concurrent.query('COMMIT;');
    await check("(SELECT array_agg(operation ORDER BY id) FROM capture_journal)=ARRAY['INSERT','DELETE']");

    scenario = 'required provider, non-Stripe references, SQL failure rollback';
    await reset();
    await query(pc('unknown') + `INSERT INTO payment_session(id,currency_code,amount,raw_amount,provider_id,payment_collection_id) VALUES ('manual','eur',100,'{"value":"100","precision":20}','manual','unknown');`);
    await check("EXISTS (SELECT 1 FROM capture_journal WHERE entity='payment_session' AND new_values->>'provider_id'='manual' AND new_values->>'payment_collection_id'='unknown')");
    await query(`DO $$ BEGIN
      BEGIN INSERT INTO payment_session(id,currency_code,amount,raw_amount,provider_id,payment_collection_id) VALUES ('invalid','eur',100,'{}',NULL,'unknown');
        RAISE EXCEPTION 'Expected not-null violation';
      EXCEPTION WHEN not_null_violation THEN NULL; END;
    END $$;`);
    await check("NOT EXISTS (SELECT 1 FROM payment_session WHERE id='invalid') AND NOT EXISTS (SELECT 1 FROM capture_journal WHERE new_values->>'id'='invalid')");

    scenario = 'journal failure rolls source write back';
    await query(`ALTER TABLE capture_journal ADD CONSTRAINT reject_failure CHECK (new_values->>'id' IS DISTINCT FROM 'journal_failure');
      DO $$ BEGIN BEGIN INSERT INTO cart(id,currency_code) VALUES ('journal_failure','eur');
        RAISE EXCEPTION 'Expected journal failure';
      EXCEPTION WHEN check_violation THEN NULL; END; END $$;`);
    await check("NOT EXISTS (SELECT 1 FROM cart WHERE id='journal_failure') AND NOT EXISTS (SELECT 1 FROM capture_journal WHERE new_values->>'id'='journal_failure')");

    scenario = 'SQL session interruption rolls back transaction';
    const interrupted = await session();
    await assert.rejects(interrupted.query('BEGIN; ' + cart('interrupted') + ' SELECT 1/0;'));
    assert.notEqual(await interrupted.close(), 0);
    sessions.splice(sessions.indexOf(interrupted), 1);
    await check("NOT EXISTS (SELECT 1 FROM cart WHERE id='interrupted') AND NOT EXISTS (SELECT 1 FROM capture_journal WHERE new_values->>'id'='interrupted')");

    scenario = 'truncate limitation';
    await reset();
    await query('TRUNCATE cart CASCADE;');
    await check('NOT EXISTS (SELECT 1 FROM capture_journal)');
  } catch (error) {
    throw new Error(`Capture scenario failed: ${scenario}`, { cause: error });
  } finally {
    const codes = [];
    for (const session of sessions) codes.push(await session.close());
    assert.ok(codes.every(code => code === 0), 'SQL session termination failed');
  }
  console.log('CAPTURE_R63_REAL_SCHEMA=SUCCESS');
}
module.exports = { captureSql, runCapture, openSession };
if (require.main === module) {
  const target = JSON.parse(fs.readFileSync(0, 'utf8'));
  runCapture(target).catch(error => { console.log(error.message); process.exitCode = 1; });
}
