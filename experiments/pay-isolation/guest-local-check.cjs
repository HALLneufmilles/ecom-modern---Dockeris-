'use strict';
// Step 5 probes only. Invalid cart proof prevents all order/access workflows.
const assert=require('node:assert/strict');
const {createHash,randomBytes}=require('node:crypto');
const fs=require('node:fs');
let stage='configuration';
async function backend(input){
  stage='loaded-source-hashes';
  for(const [file,hash] of Object.entries(input.hashes)){
    assert.ok(file.startsWith('src/')&&!file.includes('..'));
    assert.equal(createHash('sha256').update(fs.readFileSync('/medusa/apps/backend/'+file)).digest('hex'),hash);
  }
  stage='loaded-configuration';
  assert.equal(process.env.MVDW_PAY_PROTECTION_ENABLED,'true');
  assert.equal(process.env.STRIPE_CHECKOUT_ENVIRONMENT,'test');
  assert.match(process.env.STRIPE_API_KEY,/^(sk|rk)_test_/);
  assert.match(process.env.STRIPE_WEBHOOK_SECRET,/^whsec_/);
  const keys=['MVDW_GUEST_INTERNAL_SECRET','MVDW_GUEST_LIMIT_PEPPER','MVDW_GUEST_FIRST_ACCESS_SECRET'].map(k=>process.env[k]);
  keys.forEach(k=>assert.match(k,/^[a-f0-9]{64}$/));
  assert.equal(new Set([...keys,process.env.MVDW_GUEST_CART_SECRET]).size,4);
  const url=new URL(process.env.DATABASE_URL);
  assert.equal(url.hostname,'postgres');assert.equal(url.username,'mvdw_capture_app');assert.equal(url.pathname,'/medusa');
  const {Client}=require('pg'),db=new Client({connectionString:url.toString(),connectionTimeoutMillis:5000});
  stage='restricted-database-connection';
  await db.connect();
  try{
    await db.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s'");
    stage='restricted-role';
    const identity=(await db.query(`SELECT current_database() db,current_user usr,rolsuper,rolinherit,rolcanlogin,
      rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,
      has_schema_privilege(current_user,'public','CREATE') ddl,
      pg_has_role(current_user,'mvdw_capture_owner','MEMBER') owner_member,
      pg_has_role(current_user,'mvdw_capture_migrator','MEMBER') migrator_member
      FROM pg_roles WHERE rolname=current_user`)).rows[0];
    assert.deepEqual(identity,{db:'medusa',usr:'mvdw_capture_app',rolsuper:false,rolinherit:false,rolcanlogin:true,
      rolcreatedb:false,rolcreaterole:false,rolreplication:false,rolbypassrls:false,ddl:false,owner_member:false,migrator_member:false});
    stage='technical-table-privileges';
    for(const table of ['a2_guest_exchange_limit','a2_guest_internal_nonce']){
      const owner=(await db.query('SELECT pg_get_userbyid(relowner) owner FROM pg_class WHERE oid=$1::regclass',['public.'+table])).rows[0];
      assert.equal(owner.owner,'mvdw_capture_owner');
      for(const privilege of ['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']){
        const actual=(await db.query('SELECT has_table_privilege(current_user,$1,$2) allowed',['public.'+table,privilege])).rows[0].allowed;
        assert.equal(actual,privilege==='INSERT'||(table==='a2_guest_exchange_limit'&&['SELECT','UPDATE'].includes(privilege)));
      }
    }
    for(const [column,want] of [['nonce_hash',true],['expires_at',false]]){
      assert.equal((await db.query("SELECT has_column_privilege(current_user,'public.a2_guest_internal_nonce',$1,'SELECT') allowed",[column])).rows[0].allowed,want);
    }
    await db.query('COMMIT');
    console.log('GUEST_LOADED_BACKEND_AND_ROLE=SUCCESS');
  }finally{await db.end();}
}
async function expressChecks(){
  stage='express-configuration';
  const {sign}=require('/usr/src/app/guest-internal-auth.cjs');
  const {createInternalGuestHttpTransport}=require('/usr/src/app/guest-internal-client.cjs');
  const secret=process.env.MVDW_GUEST_INTERNAL_SECRET;
  assert.match(secret,/^[a-f0-9]{64}$/);
  assert.equal(process.env.MVDW_GUEST_INTERNAL_URL,'http://medusa:9000');
  assert.equal(process.env.MVDW_GUEST_TRUSTED_PROXIES,'[]');
  assert.ok(!process.env.MVDW_GUEST_LIMIT_PEPPER&&!process.env.MVDW_GUEST_FIRST_ACCESS_SECRET);
  const transport=createInternalGuestHttpTransport({baseUrl:process.env.MVDW_GUEST_INTERNAL_URL});
  const path='/internal/guest/exchange',method='POST';
  // No orderId => validated rejection BEFORE limiter or business service calls.
  const body=Buffer.from('{\n "probe": "é", "orderId": null\n}','utf8');
  const headers=sign({secret,method,path,body});
  const request=(bytes,auth)=>transport({method,path,headers:auth,body:bytes});
  stage='unsigned-refusal';
  assert.deepEqual(await request(body,{}),{status:401,body:{error:'internal_unauthorized'}});
  stage='altered-bytes-refusal';
  assert.deepEqual(await request(Buffer.concat([body,Buffer.from(' ')]),headers),{status:401,body:{error:'internal_unauthorized'}});
  stage='signed-exact-bytes';
  assert.deepEqual(await request(body,headers),{status:400,body:{error:'invalid_request'}});
  stage='persistent-replay-refusal';
  assert.deepEqual(await request(body,headers),{status:401,body:{error:'internal_unauthorized'}});
  console.log('GUEST_HTTP_SIGNED_UNSIGNED_EXACT_BYTES_REPLAY=SUCCESS');
  const suffix=randomBytes(12).toString('hex');
  const cartId='cart_step5_'+suffix,stripeSessionId='cs_step5_'+suffix;
  const ip='2001:db8::'+suffix.slice(0,4)+':'+suffix.slice(4,8)+':'+suffix.slice(8,12);
  const firstPath='/internal/guest/first-access';
  const firstBody=Buffer.from(JSON.stringify({cartId,stripeSessionId,cartProof:'step5-invalid-proof',clientIp:ip}));
  stage='technical-http-limiter';
  for(let i=0;i<6;i++){
    const result=await transport({method,path:firstPath,body:firstBody,headers:sign({secret,method,path:firstPath,body:firstBody})});
    if(i<5)assert.deepEqual(result,{status:200,body:{access:null}});
    else{
      assert.equal(result.status,429);assert.equal(result.body.error,'exchange_temporarily_limited');
      assert.ok(Number.isInteger(result.body.retryAfterSeconds)&&result.body.retryAfterSeconds>0&&result.body.retryAfterSeconds<=900);
    }
  }
  console.log('GUEST_HTTP_TECHNICAL_LIMITER=SUCCESS');
  // Actual Express process, not just a client instantiated by this probe.
  // Invalid proof returns null before the first-access store is called.
  stage='active-express-to-medusa';
  const response=await fetch('http://127.0.0.1:5000/guest-orders/checkout-return',{
    method,redirect:'error',signal:AbortSignal.timeout(5000),
    headers:{'Content-Type':'application/json',Origin:process.env.MVDW_GUEST_ORDER_ORIGIN,
      Cookie:'mvdw_guest_cart_proof=step5-invalid-proof','X-Forwarded-For':'203.0.113.250'},
    body:JSON.stringify({cartId:'cart_bff_'+suffix,stripeSessionId}),
  });
  assert.equal(response.status,401);assert.deepEqual(await response.json(),{error:'exchange_unavailable'});
  assert.equal(response.headers.get('set-cookie'),null);
  assert.equal(response.headers.get('cache-control'),'no-store');
  console.log('GUEST_SIGNED_HTTP_BYTES_REPLAY_AND_BFF=SUCCESS');
}
async function check(input){
  try{
    if(input.mode==='backend')await backend(input);
    else if(input.mode==='express')await expressChecks();
    else throw Error('INVALID_MODE');
  }catch{
    // Never print exceptions, request headers, environment or response content.
    console.error('GUEST_STEP_5_CHECK=FAILED mode='+(input.mode==='backend'?'backend':'express')+' stage='+stage);
    process.exitCode=1;
  }
}
module.exports={check};
