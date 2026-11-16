'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {clientAddressResolver,postgresLimiter}=require('./guest-exchange-limits.cjs');
const {postgresReplayStore}=require('./internal-auth.cjs');
const {createInternalGuestHandler}=require('./internal-bridge.cjs');
const {createInternalGuestClient}=require('./guest-internal-client.cjs');
let stage='identity';
async function main(){
 require('./runtime.cjs').barrier();
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 assert.match(input.db,/^mvdw_schema_it_[a-f0-9]{8}$/);assert.match(input.password,/^[a-f0-9]{64}$/);
 const db=require('knex')({client:'pg',connection:{host:'127.0.0.1',port:5432,user:'mvdw_capture_app',password:input.password,database:input.db},pool:{min:0,max:4}});
 try{
  const who=(await db.raw('SELECT current_database() db,current_user usr')).rows[0];assert.deepEqual(who,{db:input.db,usr:'mvdw_capture_app'});
  stage='channel';let calls=0,recorded;
  const handler=createInternalGuestHandler({secret:input.secret,replayStore:postgresReplayStore(db),limiter:postgresLimiter(db,input.pepper),exchange:async()=>{calls++;return {token:'s'.repeat(43)};},read:async(id)=>({id})});
  const client=createInternalGuestClient({secret:input.secret,transport:async req=>{recorded=req;return handler(req);}});
  const ip=clientAddressResolver()({socket:{remoteAddress:'192.0.2.8'},headers:{'x-forwarded-for':'203.0.113.1'}});
  assert.equal(ip,'192.0.2.8');
  for(let i=0;i<5;i++)assert.ok((await client.exchange('order_example','fictional',ip)).session);
  assert.equal((await client.exchange('order_example','fictional',ip)).limited,true);assert.equal(calls,5);
  assert.equal((await handler(recorded)).status,401);assert.equal(calls,5);
  assert.deepEqual(await client.read('order_example','fictional'),{id:'order_example'});
  stage='unavailable';
  const broken=createInternalGuestHandler({secret:input.secret,replayStore:{claim:async()=>{throw Error('down');}},limiter:postgresLimiter(db,input.pepper),exchange:async()=>{calls++;},read:async()=>null});
  const failed=createInternalGuestClient({secret:input.secret,transport:broken});
  await assert.rejects(failed.exchange('order_other','fictional',ip));assert.equal(calls,5);
  console.log('GUEST_CHANNEL_POSTGRES=SUCCESS');
 }finally{await db.destroy();}
}
main().catch(error=>{console.error('ISOLATED_RUNTIME_FAILED stage=guest-channel-'+stage+' code='+(/^[A-Z0-9_]{2,30}$/.test(error.code||'')?error.code:'ASSERTION'));process.exitCode=1;});
