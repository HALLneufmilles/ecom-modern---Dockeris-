'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createFirstGuestAccess}=require('../medusa/apps/backend/src/modules/guest-order-access/first-access-prepared.cjs');
function setup(){
 let records=[],valid=true,queue=Promise.resolve();
 const store={withCorrelatedOrderLock:(cart,session,fn)=>{
  const work=queue.then(()=>fn({isFinalizedGuestOrder:async(c,s,o)=>valid&&c==='cart_test'&&s==='cs_test'&&o==='order_test',findAccessHistory:async()=>records.slice(),createAccess:async r=>records.push(r)},'order_test'));
  queue=work.catch(()=>{});return work;
 }};
 const issue=createFirstGuestAccess({secret:'x'.repeat(64),store,now:()=>new Date('2026-01-01T00:00:00Z')});
 return {issue,records:()=>records,setValid:x=>valid=x};
}
test('concurrent returns and interrupted response recover the same access without revocation',async()=>{
 const s=setup(),input={cartId:'cart_test',stripeSessionId:'cs_test'};
 const [a,b]=await Promise.all([s.issue(input),s.issue(input)]);
 assert.deepEqual(a,b);assert.equal((await s.issue(input)).token,a.token);
 assert.equal(s.records().length,1);assert.equal(a.expiresAt.toISOString(),'2026-04-01T00:00:00.000Z');
 assert.notEqual(s.records()[0].token_hash,a.token);
});
test('uncorrelated, revoked, expired and unrelated accesses never trigger issuance',async()=>{
 const s=setup(),input={cartId:'cart_test',stripeSessionId:'cs_test'};
 assert.equal(await s.issue({...input,stripeSessionId:'cs_other'}),null);
 s.setValid(false);assert.equal(await s.issue(input),null);s.setValid(true);
 const access=await s.issue(input);assert.ok(access);
 s.records()[0].revoked_at=new Date();assert.equal(await s.issue(input),null);
 s.records()[0].revoked_at=null;s.records()[0].expires_at=new Date('2025-01-01');assert.equal(await s.issue(input),null);
 s.records()[0].expires_at=new Date('2027-01-01');s.records()[0].deleted_at=new Date();assert.equal(await s.issue(input),null);
 s.records()[0].deleted_at=null;
 s.records()[0].expires_at=new Date('2027-01-01');s.records()[0].token_hash='a'.repeat(64);assert.equal(await s.issue(input),null);
 assert.equal(s.records().length,1);
});
test('storage and correlation failures propagate without releasing a token',async()=>{
 const broken=createFirstGuestAccess({secret:'x'.repeat(64),store:{withCorrelatedOrderLock:async(_c,_s,fn)=>fn({isFinalizedGuestOrder:async()=>{throw Error('unavailable');}},'order_test')}});
 await assert.rejects(broken({cartId:'cart_test',stripeSessionId:'cs_test'}),/unavailable/);
 assert.throws(()=>createFirstGuestAccess({secret:'short',store:{withCorrelatedOrderLock(){}}}),/CONFIGURATION_INVALID/);
});
