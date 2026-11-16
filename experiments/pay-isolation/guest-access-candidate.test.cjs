'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const {accessCandidate}=require('./guest-access-candidate.cjs');
const filename=path.resolve(__dirname,'../../medusa/apps/backend/src/modules/guest-order-access/service.ts');
const original=fs.readFileSync(filename,'utf8');
const candidate=accessCandidate(original);
const dep=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));
const loaded=new Module(filename);let id=0;
loaded.require=name=>name==='@medusajs/framework/utils'?{ContainerRegistrationKeys:{},MedusaService:()=>class{},generateEntityId:()=>String(++id)}:name.startsWith('./models/')?{}:Module.createRequire(filename)(name);
loaded._compile(dep('typescript').transpileModule(candidate,{compilerOptions:{module:1,target:8}}).outputText,filename);
const {GuestOrderAccessTokenService:Service,isConfirmedGuestOrder:eligible}=loaded.exports;
test('pending requires explicit A2 proof; Customer and canceled Orders remain forbidden',()=>{
  assert.equal(eligible({status:'pending',customer_id:null,a2_finalized:true}),true);
  for(const order of [{status:'pending'},{status:'pending',a2_finalized:false},{status:'pending',a2_finalized:true,customer_id:'cus_other'},{status:'canceled',a2_finalized:true}])assert.equal(eligible(order),false);
  assert.equal(eligible({status:'completed',customer_id:null}),false);
  assert.equal(eligible({status:'completed',customer_id:null,a2_finalized:true}),true);
  assert.ok(original.includes('order.a2_finalized === true && !order.customer_id'));
  assert.throws(()=>accessCandidate('unexpected source'));
});
test('loss of A2 evidence refuses issuance, verification, exchange and existing session; rotation still revokes',async()=>{
  let proof=true;const accesses=[],sessions=[];
  const tx={retrieveGuestOrder:async()=>({status:'pending',customer_id:null,a2_finalized:proof}),
    revokeActive:async(id,at)=>accesses.forEach(r=>r.revoked_at=at),revokeActiveSessions:async(id,at)=>sessions.forEach(r=>r.revoked_at=at),
    create:async row=>accesses.push(row),createSession:async row=>sessions.push(row),
    findByOrderAndHash:async(id,hash)=>accesses.find(r=>r.order_id===id&&r.token_hash===hash),
    findById:async id=>accesses.find(r=>r.id===id),findSessionByOrderAndHash:async(id,hash)=>sessions.find(r=>r.order_id===id&&r.session_hash===hash)};
  const service=new Service({withOrderLock:async(id,action)=>action(tx)});
  const access=await service.issue('order_fiction'),session=await service.exchange('order_fiction',access.token);
  assert.ok(session);assert.notEqual(accesses[0].token_hash,access.token);
  assert.equal(await service.verifySession('order_fiction',session.token),true);
  proof=false;
  await assert.rejects(service.issue('order_fiction'));
  assert.equal(await service.verify('order_fiction',access.token),false);
  assert.equal(await service.exchange('order_fiction',access.token),null);
  assert.equal(await service.verifySession('order_fiction',session.token),false);
  proof=true;await service.renew('order_fiction');
  assert.equal(await service.verify('order_fiction',access.token),false);
  assert.equal(await service.verifySession('order_fiction',session.token),false);
});
test('guest access mode cannot validate or run another campaign',()=>{
  const {options}=require('./schema-copy.cjs');
  const args=['restore','--context','desktop-linux','--engine','fiction','--approved-archive','a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2','--approved-sql','b'.repeat(64),'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
  assert.equal(options([...args,'--capture','medusa-isolated','--guest-access-only','true'])['guest-access-only'],'true');
  assert.throws(()=>options([...args,'--guest-access-only','true']));
  for(const other of ['guest-only','compensation-only','recovery-only','collection-only'])assert.throws(()=>options([...args,'--capture','medusa-isolated','--guest-access-only','true','--'+other,'true']));
});
