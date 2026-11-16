'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {guestCandidate}=require('./guest-checkout-candidate.cjs');
test('guest lab uses the shared protected handler unchanged and refuses source drift',()=>{
  const source=fs.readFileSync(path.resolve(__dirname,'../../medusa/apps/backend/src/modules/stripe-reconciliation/protected-checkout.ts'),'utf8');
  const candidate=guestCandidate(source);
  assert.equal(candidate,source);
  assert.throws(()=>guestCandidate('unexpected source'));assert.throws(()=>guestCandidate(source+source));
  const express=fs.readFileSync(path.resolve(__dirname,'../../server.js'),'utf8');
  assert.ok(express.includes('guest_checkout_payment_not_available'));
});
test('guest-only mode requires the protected disposable restore and excludes other modes',()=>{
  const {options}=require('./schema-copy.cjs');
  const args=['restore','--context','desktop-linux','--engine','fiction','--approved-archive','a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2','--approved-sql','b'.repeat(64),'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
  assert.equal(options([...args,'--capture','medusa-isolated','--guest-only','true'])['guest-only'],'true');
  assert.throws(()=>options([...args,'--guest-only','true']));
  for(const other of ['compensation-only','recovery-only','collection-only'])assert.throws(()=>options([...args,'--capture','medusa-isolated','--guest-only','true','--'+other,'true']));
});
