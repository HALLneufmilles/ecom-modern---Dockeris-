'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/prepared-migrations');
const {Migration20261107000000: Capture}=require(path.join(dir,'Migration20261107000000.js'));

test('capture refuses a nontransactional runner before queuing any SQL',async()=>{
  const migration=new Capture();
  await assert.rejects(migration.up(),/requires a migration transaction/);
  assert.deepEqual(migration.getQueries(),[]);
});

test('MikroORM receives the owner check then the validated capture SQL unchanged',async()=>{
  const migration=new Capture();
  migration.setTransactionContext({});
  await migration.up();
  const statements=migration.getQueries();
  assert.equal(statements.length,2);
  assert.match(statements[0],/session_user = current_user/);
  assert.equal(statements[1],fs.readFileSync(path.join(__dirname,'capture-durable.sql'),'utf8'));
  assert.throws(()=>migration.down(),/cannot be reverted/);
});
