'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { captureSql, runCapture } = require('./capture-real.cjs');

test('reuse R6.3 capture without recreating Medusa tables', () => {
  const sql = captureSql();
  const tables = [...sql.matchAll(/CREATE TABLE (\w+)/g)].map(match => match[1]);
  assert.deepEqual(tables, ['capture_journal']);
  const original = fs.readFileSync(path.resolve(__dirname, '../../medusa/apps/backend/src/modules/stripe-reconciliation/__tests__/capture-poc.sql'), 'utf8');
  assert.ok(original.endsWith(sql));
  for (const name of ['payment_session','payment_collection','cart','order','cart_payment_collection','order_cart','order_payment_collection']) assert.ok(sql.includes(`'${name}'`));
});

test('SQL assertion failure closes every opened session', async () => {
  let closed = 0;
  await assert.rejects(runCapture({ db: 'test' }, () => ({
    async query(sql) { return sql.includes('current_database') ? 'test' : 'f'; },
    async close() { closed++; return 0; }
  })), /installation/);
  assert.equal(closed, 1);
});
