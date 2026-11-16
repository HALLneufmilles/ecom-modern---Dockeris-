'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {postgresLimiter,limitKeys,guardedExchange,clientAddressResolver}=require('./guest-exchange-limits.cjs');
let stage='identity';
async function main(){
 require('./runtime.cjs').barrier();
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 assert.match(input.db,/^mvdw_schema_it_[a-f0-9]{8}$/);assert.match(input.password,/^[a-f0-9]{64}$/);
 const db=require('knex')({client:'pg',connection:{host:'127.0.0.1',port:5432,user:'mvdw_capture_app',password:input.password,database:input.db},pool:{min:0,max:6}});
 const pepper=input.pepper,ip='198.51.100.1';
 try{
  const who=(await db.raw('SELECT current_database() db,current_user usr')).rows[0];assert.deepEqual(who,{db:input.db,usr:'mvdw_capture_app'});
  const limiter=postgresLimiter(db,pepper);
  if(input.phase==='initial'){
   stage='shared-ip';
   for(let order=0;order<4;order++)for(let attempt=0;attempt<5;attempt++)assert.equal((await limiter.take(ip,'order_'+order)).allowed,true);
   assert.equal((await limiter.take(ip,'order_next')).allowed,false);
   assert.equal((await limiter.take('198.51.100.2','order_0')).allowed,true);
   stage='concurrency';
   const attempts=await Promise.all(Array.from({length:30},()=>limiter.take('203.0.113.1','order_race')));
   assert.equal(attempts.filter(x=>x.allowed).length,5);
   const keys=limitKeys('203.0.113.1','order_race',pepper);
   assert.equal((await db('a2_guest_exchange_limit').where({bucket_key:keys.ip}).first()).attempts,20);
   assert.equal((await db('a2_guest_exchange_limit').where({bucket_key:keys.pair}).first()).attempts,5);
   const rows=await db('a2_guest_exchange_limit').select('*');
   assert.ok(rows.every(r=>/^[a-f0-9]{64}$/.test(r.bucket_key)));
   console.log('GUEST_LIMITS_CONCURRENCY_AND_NAT=SUCCESS');return;
  }
  assert.equal(input.phase,'restart');stage='restart';
  const keys=limitKeys(ip,'order_0',pepper),before=await db('a2_guest_exchange_limit').where({bucket_key:keys.ip}).first();
  assert.equal(before.attempts,20);
  const refused=await limiter.take(ip,'order_after_restart');assert.equal(refused.allowed,false);assert.ok(refused.retryAfterSeconds>0&&refused.retryAfterSeconds<=900);
  const after=await db('a2_guest_exchange_limit').where({bucket_key:keys.ip}).first();assert.equal(+after.window_start,+before.window_start);
  stage='expiry';
  await db('a2_guest_exchange_limit').whereIn('bucket_key',[keys.ip,keys.pair]).update({window_start:db.raw("clock_timestamp()-interval '16 minutes'"),attempt_times:db.raw("ARRAY(SELECT t-interval '16 minutes' FROM unnest(attempt_times) t)")});
  assert.equal((await limiter.take(ip,'order_0')).allowed,true);
  stage='unavailable-storage';
  let called=0;
  const unavailable={transaction:action=>db.transaction(async trx=>{await trx.raw('SET LOCAL search_path=pg_catalog');return action(trx);})};
  const response=await guardedExchange({req:{socket:{remoteAddress:'192.0.2.1'},headers:{}},orderId:'order_missing',token:'fictional',resolveAddress:clientAddressResolver(),limiter:postgresLimiter(unavailable,pepper),exchange:async()=>{called++;}});
  assert.equal(response.status,503);assert.equal(called,0);
  console.log('GUEST_LIMITS_RESTART_EXPIRY_AND_FAIL_CLOSED=SUCCESS');
 }finally{await db.destroy();}
}
main().catch(error=>{console.error('ISOLATED_RUNTIME_FAILED stage=guest-limits-'+stage+' code='+(/^[A-Z0-9_]{2,30}$/.test(error.code||'')?error.code:'ASSERTION'));process.exitCode=1;});
