'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {accessCandidate,proofSQL}=require('./guest-access-candidate.cjs');
test('promoted guest eligibility retains laboratory proof and fixture factory',()=>{
 const source=fs.readFileSync(path.resolve(__dirname,'../../medusa/apps/backend/src/modules/guest-order-access/service.ts'),'utf8');
 assert.ok(source.includes('.raw(finalizedSql)'));
 const candidate=accessCandidate(source);
 assert.ok(candidate.includes('createGuestAccessLabService'));
 assert.throws(()=>accessCandidate(source.replace('.raw(finalizedSql)','.raw("incomplete proof")')));
});
