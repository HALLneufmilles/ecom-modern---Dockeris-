'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {verify,runtimeDiagnostic}=require('./medusa-isolated.cjs');

test('compensation-only requires the approved disposable Medusa restore',()=>{
  const {options}=require('./schema-copy.cjs');
  const args=['restore','--context','desktop-linux','--engine','fixture-engine',
    '--approved-archive','a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2',
    '--approved-sql','b'.repeat(64),'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
  assert.equal(options([...args,'--capture','medusa-isolated','--compensation-only','true'])['compensation-only'],'true');
  assert.throws(()=>options([...args,'--compensation-only','true']));
  assert.throws(()=>options([...args,'--capture','roles-lab','--compensation-only','true']));
  assert.throws(()=>options([...args,'--capture','medusa-isolated','--compensation-only','false']));
});
test('recovery-only refuses ambiguous or non-Medusa scope',()=>{
  const {options}=require('./schema-copy.cjs');
  const args=['restore','--context','desktop-linux','--engine','fixture-engine',
    '--approved-archive','a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2',
    '--approved-sql','b'.repeat(64),'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
  assert.equal(options([...args,'--capture','medusa-isolated','--recovery-only','true'])['recovery-only'],'true');
  assert.throws(()=>options([...args,'--recovery-only','true']));
  assert.throws(()=>options([...args,'--capture','roles-lab','--recovery-only','true']));
  assert.throws(()=>options([...args,'--capture','medusa-isolated','--compensation-only','true','--recovery-only','true']));
});

test('preserves numbered payment stages while discarding raw stderr and secrets',()=>{
  assert.deepEqual(runtimeDiagnostic('hidden output\nISOLATED_RUNTIME_FAILED stage=pay02-response-loss code=PAY02_DUPLICATE_EFFECT\r\n'),{stage:'pay02-response-loss',code:'PAY02_DUPLICATE_EFFECT'});
  assert.equal(runtimeDiagnostic('postgresql://private:password@host/db'),null);
  assert.equal(runtimeDiagnostic('ISOLATED_RUNTIME_FAILED stage=pay02-response-loss code=ERROR password=secret'),null);
});
const {barrier,verifyMedusaVersions,safeFailureMessage}=require('./medusa-isolated-runtime.cjs');
test('runtime details retain loader errors and redact URLs and credential assignments',()=>{
  assert.equal(safeFailureMessage(Error('Unable to resolve cache')),'Unable to resolve cache');
  const message=safeFailureMessage(Error('connect postgresql://user:fiction@host/db password=fiction\nloader failed'));
  assert.ok(!message.includes('fiction'));
  assert.ok(!message.includes('\n'));
  assert.ok(message.includes('loader failed'));
});
test('checks the actual Medusa manifests including the non-exported framework manifest',()=>{
  verifyMedusaVersions(require('node:path').resolve(__dirname,'../../medusa/node_modules'));
});
const {cleanup}=require('./medusa-isolated-cleanup.cjs');
const t={nonce:'a'.repeat(32),id:'b'.repeat(64)},id='c'.repeat(64),image='sha256:'+'d'.repeat(64);
function fixture(){return {Id:id,Name:`/pay-medusa-${t.nonce}`,Image:image,
 Config:{Image:image,Labels:{'mvdw.pay.runtime':t.nonce},User:'1000:1000',Entrypoint:['/usr/bin/env'],Cmd:['-i','PATH=/usr/local/bin:/usr/bin:/bin','node','-e','setInterval(()=>{},1000)']},
 HostConfig:{NetworkMode:`container:${t.id}`,Privileged:false,ReadonlyRootfs:true,CapDrop:['ALL'],CapAdd:[],SecurityOpt:['no-new-privileges'],PortBindings:{},PublishAllPorts:false,Tmpfs:{'/lab/app':'rw','/tmp':'rw'}},Mounts:[],NetworkSettings:{Networks:{}}};}
test('accepts only the owned network-namespace runtime contract',()=>verify(fixture(),t,image,id));
test('refuses altered identity, network, privilege, mounts and startup',()=>{
 for(const change of [c=>c.Id='wrong',c=>c.Config.Labels={},c=>c.HostConfig.NetworkMode='bridge',c=>c.HostConfig.Privileged=true,
 c=>c.HostConfig.CapAdd=['NET_ADMIN'],c=>c.HostConfig.Binds=['/:/host'],c=>c.Mounts=[{Type:'volume',Destination:'/lab'}],
 c=>c.HostConfig.PortBindings={'9000/tcp':[{}]},c=>c.Config.Cmd=['npm','run','dev'],c=>c.Config.User='0:0',
 c=>c.NetworkSettings.Networks={principal:{}},c=>c.HostConfig.SecurityOpt=[],c=>c.HostConfig.Tmpfs={'/lab':'rw','/tmp':'rw'}]) {
   const c=fixture();change(c);assert.throws(()=>verify(c,t,image,id));
 }
});
test('kernel barrier refuses an interface, a route, capabilities or privilege escalation',()=>{
 const base={'/proc/net/route':'header\n','/proc/net/ipv6_route':'000 lo\n','/proc/self/status':'CapEff:\t00000000\nNoNewPrivs:\t1\n'};
 const fake=(data=base,interfaces=['lo'])=>({readdirSync:()=>interfaces,readFileSync:p=>data[p]});
 barrier(fake());assert.throws(()=>barrier(fake(base,['lo','eth0'])));
 for(const [p,v] of [['/proc/net/route','header\nroute'],['/proc/net/ipv6_route','000 eth0'],['/proc/self/status','CapEff:\t00000001\nNoNewPrivs:\t1\n'],['/proc/self/status','CapEff:\t00000000\nNoNewPrivs:\t0\n']]) assert.throws(()=>barrier(fake({...base,[p]:v})));
});
test('recovery verifies an absent runtime without removing anything',()=>{
  const calls=[];
  cleanup({...t,context:'desktop-linux',engine:'engine'},(cmd,a)=>{
    calls.push(a);return {status:0,stdout:a.includes('info')?'engine':a.includes('context')&&a.includes('inspect')?'npipe:////./pipe/dockerDesktopLinuxEngine':''};
  },{});
  assert.ok(calls.every(a=>!a.includes('rm')));
});
test('recovery removes only a fully verified runtime and checks disappearance',()=>{
  for(const mismatch of [false,true]) {
    let present=true;const calls=[];
    const run=(cmd,a)=>{
      calls.push(a);let value='';
      if(a.includes('info'))value='engine';
      else if(a.includes('context')&&a.includes('inspect'))value='npipe:////./pipe/dockerDesktopLinuxEngine';
      else if(a.includes('ps'))value=present?id:'';
      else if(a.includes('image'))value=JSON.stringify({Id:image,Os:'linux'});
      else if(a.includes('inspect')) {const c=fixture();if(mismatch)c.Config.Labels={};value=JSON.stringify(c);}
      else if(a.includes('rm')){assert.equal(a.at(-1),id);present=false;}
      return {status:0,stdout:value};
    };
    const execute=()=>cleanup({...t,context:'desktop-linux',engine:'engine'},run,{});
    if(mismatch){assert.throws(execute);assert.ok(calls.every(a=>!a.includes('rm')));}
    else {execute();assert.equal(present,false);assert.ok(calls.at(-1).includes('ps'));}
  }
});
