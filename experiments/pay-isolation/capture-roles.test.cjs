'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setupSql, denied, runRoles } = require('./capture-roles.cjs');
const { openSession } = require('./capture-real.cjs');

test('prepared backend SQL remains byte-identical to the validated laboratory candidate', () => {
  const lab = fs.readFileSync(path.join(__dirname, 'capture-durable.sql'));
  const prepared = fs.readFileSync(path.resolve(__dirname, '../../medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations/capture-r63.sql'));
  assert.deepEqual(prepared, lab);
});

test('role setup refuses a non-laboratory database or identifier injection', () => {
  for (const name of ['medusa','postgres','mvdw_schema_it_x','mvdw_schema_it_12345678";DROP DATABASE medusa;']) {
    assert.throws(() => setupSql(name));
  }
  assert.match(setupSql('mvdw_schema_it_12345678'), /NOINHERIT NOSUPERUSER/);
});

test('the SQL refusal assertion cannot swallow arbitrary errors', () => {
  assert.throws(() => denied('SELECT 1','P0001'));
  assert.throws(() => denied('SELECT 1','OTHERS'));
  assert.match(denied('TRUNCATE public.cart'), /SQLSTATE '42501'/);
  assert.match(denied('TRUNCATE public.cart','55000'), /SQLSTATE '55000'/);
});

test('session user is restricted before any Docker operation', () => {
  assert.throws(() => openSession({user:'medusa'}), /Unexpected laboratory SQL user/);
});

test('role lab stops before installation on wrong DB and closes connection', async () => {
  const calls = [];
  let closed = false;
  await assert.rejects(runRoles({db:'mvdw_schema_it_12345678'}, () => ({
    async query(sql) { calls.push(sql); return 'medusa'; },
    async close() { closed=true; return 0; }
  })), /isolated target identity/);
  assert.deepEqual(calls, ['SELECT current_database();']);
  assert.equal(closed,true);
});

test('role lab refuses a populated source projection before creating roles', async () => {
  const calls = [];
  await assert.rejects(runRoles({db:'mvdw_schema_it_12345678'}, () => ({
    async query(sql) { calls.push(sql); return sql.includes('current_database')?'mvdw_schema_it_12345678':'f'; },
    async close() { return 0; }
  })), /role separation/);
  assert.equal(calls.length,2);
  assert.ok(calls.every(sql => !sql.includes('CREATE ROLE')));
});
