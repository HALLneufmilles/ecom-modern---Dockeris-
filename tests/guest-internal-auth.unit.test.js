'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {sign,verify,postgresReplayStore}=require('../guest-internal-auth.cjs');
test('signed internal requests bind exact bytes, route and time and reject replay',async()=>{
 const secret='x'.repeat(64),now=1700000000000,body=Buffer.from('{"order":"order_test"}'),path='/internal/guest/exchange';
 const headers=sign({secret,method:'POST',path,body,now,nonce:'a'.repeat(64)}),used=new Set();
 const replayStore={claim:async nonce=>{if(used.has(nonce))return false;used.add(nonce);return true;}};
 const args={secret,method:'POST',path,body,headers,replayStore,now};
 assert.equal(await verify({...args,body:Buffer.from('{}')}),false);
 assert.equal(await verify({...args,path:'/internal/guest/revoke'}),false);
 assert.equal(await verify({...args,now:now+60001}),false);
 assert.equal(await verify({...args,headers:{...headers,'x-guest-internal-signature':'0'.repeat(64)}}),false);
 assert.equal(used.size,0);
 assert.equal(await verify(args),true);
 assert.equal(await verify(args),false);
 assert.equal(await verify({...args,replayStore:{claim:async()=>{throw Error('unavailable');}}}),false);
 assert.throws(()=>sign({secret:'short',method:'POST',path,body,now}));
});
test('PostgreSQL replay claim is atomic and stores a digest',async()=>{
 const claims=new Set(),database={raw:async(sql,[key,expiry])=>{
  assert.match(sql,/ON CONFLICT DO NOTHING RETURNING/);assert.match(key,/^[a-f0-9]{64}$/);assert.ok(expiry instanceof Date);
  if(claims.has(key))return {rows:[]};claims.add(key);return {rows:[{nonce_hash:key}]};
 }};
 const store=postgresReplayStore(database),nonce='a'.repeat(64),expiry=new Date();
 assert.equal(await store.claim(nonce,expiry),true);assert.equal(await store.claim(nonce,expiry),false);
 assert.equal(claims.has(nonce),false);
});
