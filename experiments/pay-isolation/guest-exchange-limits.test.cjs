'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {clientAddressResolver,limitKeys,decision,guardedExchange}=require('./guest-exchange-limits.cjs');
const pepper='fictional-lab-key-not-an-operational-secret';
const req=(peer,forwarded)=>({socket:{remoteAddress:peer},headers:{'x-forwarded-for':forwarded,'x-real-ip':'1.1.1.1',forwarded:'for=1.1.1.1'}});
test('direct requests ignore forged headers; IPv4-mapped and equivalent IPv6 addresses share identity',()=>{
 const resolve=clientAddressResolver();
 assert.equal(resolve(req('198.51.100.1','203.0.113.8')),'198.51.100.1');
 assert.equal(resolve(req('::ffff:198.51.100.1','203.0.113.9')),'198.51.100.1');
 assert.deepEqual(limitKeys('::ffff:198.51.100.1','order_a',pepper),limitKeys('198.51.100.1','order_a',pepper));
 assert.deepEqual(limitKeys('2001:db8::1','order_a',pepper),limitKeys('2001:0db8:0:0:0:0:0:1','order_a',pepper));
});
test('only explicit proxy addresses can forward; first untrusted hop stops spoofed chains',()=>{
 const resolve=clientAddressResolver(['10.0.0.2','10.0.0.3']);
 assert.equal(resolve(req('10.0.0.2','198.51.100.1')),'198.51.100.1');
 assert.equal(resolve(req('10.0.0.2','198.51.100.1, 10.0.0.3')),'198.51.100.1');
 assert.equal(resolve(req('10.0.0.2','203.0.113.99, 198.51.100.1')),'198.51.100.1');
 assert.equal(resolve(req('198.51.100.1','203.0.113.99, 10.0.0.3')),'198.51.100.1');
 for(const value of [undefined,'','invalid','198.51.100.1,'.repeat(30)])assert.throws(()=>resolve(req('10.0.0.2',value)));
 assert.throws(()=>clientAddressResolver(['0.0.0.0/0']));assert.throws(()=>clientAddressResolver(['loopback']));
});
test('shared IP keeps separate Order budgets, retains the global cap and does not block another IP',()=>{
 const rows=new Map(),now=Date.now();
 const take=(ip,id,time=now)=>{const keys=limitKeys(ip,id,pepper);const value=decision(rows.get(keys.ip),rows.get(keys.pair),time);
   if(value.write){rows.set(keys.ip,value.ip);rows.set(keys.pair,value.pair);}return value;};
 for(let order=0;order<4;order++)for(let attempt=0;attempt<5;attempt++)assert.equal(take('198.51.100.1','order_'+order).allowed,true);
 const refused=take('198.51.100.1','order_next');assert.equal(refused.allowed,false);assert.equal(refused.retryAfterSeconds,900);
 assert.equal(take('198.51.100.2','order_0').allowed,true);
 assert.equal(take('198.51.100.1','order_next',now+1000).retryAfterSeconds,899);
 assert.equal(take('198.51.100.1','order_next',now+900000).allowed,true);
 for(const key of rows.keys())assert.match(key,/^[a-f0-9]{64}$/);
});
test('pair refusals consume IP budget without extending windows',()=>{
 const now=Date.now();let ip,pair;
 for(let n=0;n<20;n++){
  const result=decision(ip,pair,now+n*1000);ip=result.ip;pair=result.pair;
  assert.equal(result.allowed,n<5);assert.equal(+ip.window_start,now);assert.equal(+pair.window_start,now);
 }
 assert.equal(ip.attempts,20);assert.equal(pair.attempts,5);
 assert.equal(decision(ip,pair,now+20000).write,false);
});
test('unavailable IP/DB and exhausted quotas refuse before verifying tokens',async()=>{
 let exchanged=0;const common={req:req('198.51.100.1'),orderId:'order_a',token:'fictional',resolveAddress:clientAddressResolver(),exchange:async()=>{exchanged++;}};
 const blocked=await guardedExchange({...common,limiter:{take:async()=>({allowed:false,retryAfterSeconds:123})}});
 assert.equal(blocked.status,429);assert.equal(blocked.headers['Retry-After'],'123');
 assert.equal((await guardedExchange({...common,limiter:{take:async()=>{throw Error('DB unavailable');}}})).status,503);
 assert.equal((await guardedExchange({...common,resolveAddress:()=>{throw Error('unknown IP');}})).status,503);
 assert.equal(exchanged,0);
 await guardedExchange({...common,limiter:{take:async()=>({allowed:true})}});assert.equal(exchanged,1);
});
test('sliding window does not allow a second full burst at a fixed reset boundary',()=>{
 const now=Date.now(),first=decision(undefined,undefined,now);
 const state=decision(first.ip,first.pair,now+899000);
 assert.equal(state.ip.attempts,2);
 const expired=decision(state.ip,state.pair,now+900001);
 assert.equal(expired.ip.attempts,2); // One old event expires; the recent one remains.
});
test('empty limits database mode is exclusive and its branch never restores the Medusa archive',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module');
 const {options}=require('./schema-copy.cjs');
 const args=['restore','--context','desktop-linux','--engine','fiction','--approved-archive','a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2','--approved-sql','b'.repeat(64),'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
 assert.equal(options([...args,'--capture','medusa-isolated','--limits-only','true'])['limits-only'],'true');
 assert.throws(()=>options([...args,'--limits-only','true']));
 for(const other of ['guest-only','guest-access-only','guest-stock-only','recovery-only','compensation-only','collection-only'])assert.throws(()=>options([...args,'--capture','medusa-isolated','--limits-only','true','--'+other,'true']));
 const source=fs.readFileSync(path.join(__dirname,'schema-copy.cjs'),'utf8');
 const ts=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'))('typescript');
 const ast=ts.createSourceFile('schema-copy.cjs',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);let branch;
 function visit(n){if(ts.isIfStatement(n)&&n.expression.getText(ast)==="o['limits-only']"&&n.thenStatement.getText(ast).includes('CREATE DATABASE'))branch=n;ts.forEachChild(n,visit);}visit(ast);
 assert.ok(branch);const calls=[];
 vm.runInNewContext('(function(){'+branch.getText(ast)+'})()',{
   o:{'limits-only':'true'},id:'fictional_container',db:'mvdw_schema_it_fiction',console:{log:()=>{}},
   psql:(id,db,sql)=>{calls.push(sql);return 'mvdw_schema_it_fiction';},owned:()=>{},need:assert.ok,captureWorker:()=>calls.push('worker'),
 });
 assert.equal(calls.length,3);assert.ok(calls[0].startsWith('CREATE DATABASE'));assert.equal(calls[2],'worker');
});
