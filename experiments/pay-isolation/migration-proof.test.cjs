'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');
const {main,options,audit,verifyContainer,sameBindSource,snapshotPath,snapshotInventory,snapshotBatches,snapshotReceiver,snapshotTransfer,snapshotManifest,verifyVolume,snapshotMetrics}=require('./migration-proof.cjs');
const common=['--context','desktop-linux','--endpoint','npipe:////./pipe/docker_engine','--engine','fixture-engine','--node-image','node:22-bookworm-slim'];
const pgImage='sha256:'+'a'.repeat(64), nodeImage='sha256:'+'b'.repeat(64), business='c'.repeat(64);
function profileLine(state='complete',extra={}) {
  const fields={elapsed_ms:100,cpu_ms:10,resolve_ms:40,read_ms:30,realpath_ms:5,compile_self_ms:10,
    loader_ms:5,guard_ms:10,loads:20,resolves:15,reads:10,realpaths:8,compiled:10,refused:0,cache_modules:10,...extra};
  return `R6411_IMPORT state=${state} ${Object.entries(fields).map(([k,v])=>`${k}=${v}`).join(' ')}`;
}
function fixture(patch={}) {
  const calls=[], output=[], containers=new Map(),volumes=new Map();
  let count=0;
  const run=(cmd,args,opt)=>{
    calls.push({cmd,args,opt});
    const ok=s=>({status:0,stdout:Buffer.from(s || '')});
    if(args[0]==='context') return ok(patch.remote?'ssh://forbidden':'npipe:////./pipe/docker_engine');
    assert.equal(cmd,'docker'); assert.deepEqual(args.slice(0,2),['--context','desktop-linux']);
    const a=args.slice(2);
    if(a[0]==='volume') {
      const name=a.find(s=>s.startsWith('r6412-deps-'));
      if(a[1]==='ls') return ok([...volumes.keys()].filter(n=>a.at(-1)===`name=^${n}$`).join('\n') || (patch.preexistingVolume?'preexisting':''));
      if(a[1]==='create') {
        volumes.set(name,{Name:name,Driver:'local',Scope:'local',Options:{},Labels:{
          'mvdw.r649.run':a[a.indexOf('--label')+1].split('=')[1],'mvdw.r6412.kind':'dependencies'}});return ok(name);
      }
      if(a[1]==='inspect') {
        const v=structuredClone(volumes.get(name));if(patch.badVolumeLabel)v.Labels['mvdw.r649.run']='foreign';
        return ok(JSON.stringify(v));
      }
      if(a[1]==='rm') {if(!patch.volumeRemovalFailure)volumes.delete(name);return ok();}
      throw Error('Unexpected volume operation');
    }
    if(a[0]==='info') return ok(a.at(-1)==='{{.ID}}'?(patch.engine || 'fixture-engine'):'linux');
    if(a[0]==='image') return ok(JSON.stringify({Id:a.at(-1)==='postgres:15-alpine'?pgImage:nodeImage,Os:'linux',Config:{
      Volumes:a.at(-1)==='postgres:15-alpine'?{'/var/lib/postgresql/data':{}}:{},
      Env:patch.imageSecret?['STRIPE_API_KEY=fixture']:(a.at(-1)==='postgres:15-alpine'?['PATH=/bin',patch.badPgdata?'PGDATA=/wrong':'PGDATA=/var/lib/postgresql/data',...(patch.pgLlvmDeps?['DOCKER_PG_LLVM_DEPS=llvm-fixture']:[])]:['PATH=/bin','NODE_VERSION=22.21.0'])}}));
    if(a[0]==='create') {
      if(patch.createFailure) return {status:1};
      const id='def0123456789abc'[count++].repeat(64), app=a.includes(nodeImage),prep=a.includes('0:0');
      const flag=k=>a[a.indexOf(k)+1];
      const binds=a.flatMap((v,i)=>v==='--mount'?[a[i+1]]:[]).map(v=>{
        const parts=Object.fromEntries(v.split(',').filter(x=>x.includes('=')).map(x=>x.split('=')));
        return {Type:parts.type,Source:parts.source,Name:parts.type==='volume'?parts.source:undefined,Destination:parts.target,RW:!v.includes('readonly')};
      });
      containers.set(id,{Id:id,Name:`/${flag('--name')}`,Image:app?nodeImage:pgImage,
        Config:{Image:app?nodeImage:pgImage,User:prep?'0:0':app?'1000:1000':'',Labels:{'mvdw.r649.run':flag('--label').split('=')[1]}},State:{Running:false},
        HostConfig:{NetworkMode:app&&!prep?flag('--network'):'none',PortBindings:{},Tmpfs:prep?{}:app?{'/tmp':'','/lab/node_modules/@dtc':'ro'}:{'/var/lib/postgresql/data':'','/docker-entrypoint-initdb.d':''},
          ReadonlyRootfs:app,CapDrop:app?['ALL']:[],SecurityOpt:app?['no-new-privileges']:[]},
        NetworkSettings:{Networks:app&&!prep?{}:{none:{}}},Mounts:[...binds,...(prep?[]:[{Type:'tmpfs',Destination:app?'/tmp':'/var/lib/postgresql/data',RW:true},
          ...(app?[{Type:'tmpfs',Destination:'/lab/node_modules/@dtc',RW:false}]:[{Type:'tmpfs',Destination:'/docker-entrypoint-initdb.d',RW:true}])])]});
      return ok(id);
    }
    if(a[0]==='inspect') {
      if(a.at(-1)===business) return ok(JSON.stringify({business:{IPAddress:'172.20.0.5',Gateway:'172.20.0.1'}}));
      const c=structuredClone(containers.get(a.at(-1)));
      if(patch.badLabel) c.Config.Labels['mvdw.r649.run']='wrong';
      if(patch.published) c.HostConfig.PortBindings={'5432/tcp':[{}]};
      if(patch.maskLeak && c.Config.User==='1000:1000') c.Mounts.find(m=>m.Destination==='/lab/node_modules/@dtc').RW=true;
      if(patch.writableSnapshot && c.Name.includes('r649-linux-')) c.Mounts.find(m=>m.Type==='volume').RW=true;
      if(patch.unexpectedVolume && c.Config.User!=='1000:1000') c.Mounts.push({Type:'volume',Destination:'/unapproved',RW:true});
      // Simulate the real Docker Engine behavior: --tmpfs is declared in
      // HostConfig.Tmpfs but may be absent from docker inspect .Mounts.
      if(patch.tmpfsOmitted) c.Mounts=c.Mounts.filter(m=>m.Type!=='tmpfs');
      return ok(JSON.stringify(c));
    }
    if(a[0]==='start') {containers.get(a.at(-1)).State.Running=true;return ok();}
    if(a[0]==='ps') {
      if(!a.includes('--filter')) return ok(business);
      const filter=a.at(-1);
      if(filter.startsWith('volume=')) return ok([...containers.values()].filter(c=>c.Mounts.some(m=>m.Type==='volume' && filter===`volume=${m.Name}`)).map(c=>c.Id).join('\n'));
      return ok([...containers.values()].filter(c=>filter===`id=${c.Id}` || filter===`name=^${c.Name}$`).map(c=>c.Id).join('\n'));
    }
    if(a[0]==='rm') {if(patch.cleanupFailure)return {status:1};containers.delete(a.at(-1));return ok();}
    if(a[0]==='exec') {
      assert.notEqual(a[1],business,'Must never exec into a business container');
      if(a.includes('pg_isready')) return ok();
      if(a.includes('/proc/self/mountinfo')) {
        const c=containers.get(a[1]);
        const paths=Object.keys(c.HostConfig.Tmpfs);
        // The first path from PostgreSQL may be wrong or missing in negative tests.
        const lines=paths.flatMap((dest,i)=>{
          if(patch.missingLiveTmpfs && i===0) return [];
          const typ=patch.wrongLiveFs && i===0 ? 'ext4' : 'tmpfs';
          const ro=c.HostConfig.Tmpfs[dest]==='ro' && !patch.badMaskWrite;
          return [`${100+i} 25 0:91 / ${dest} ${ro?'ro':'rw'},relatime - ${typ} tmpfs rw`];
        });
        return ok(['1 0 0:1 / / ro - overlay overlay ro',...lines].join('\n'));
      }
      assert.ok(a.includes('/usr/bin/env') && a.includes('-i'));
      if(containers.get(a.find(v=>containers.has(v)))?.Config.User==='0:0') {
        if(patch.copyFailure) return {status:1};
        assert.equal(opt.input,undefined);
        assert.ok(Number.isInteger(opt.stdio[0]));
        assert.ok(fs.fstatSync(opt.stdio[0]).isFile());
        return patch.finalizeFailure?{status:1}:ok('SNAPSHOT_FINAL_OK');
      }
      if(patch.baselineTimeout && a.includes('runtime.cjs') && containers.get(a[1]).Name.includes('r649-app-'))
        return {status:null,error:{code:'ETIMEDOUT'},stderr:Buffer.from('R6410_RUNTIME stage=dependencies-profile elapsed_ms=100\n'+profileLine('partial'))};
      if(patch.runtimeFailure===a.at(-1))return {status:1};
      if(a.at(-1)==='measure-dependencies') return {status:0,stderr:Buffer.from(profileLine())};
      return ok(`mock-runtime-${a.at(-1)}`);
    }
    throw Error('Unexpected mocked Docker operation');
  };
  return {calls,containers,volumes,output,run,log:s=>output.push(s)};
}
function preflight(f,env={}) {main(['preflight',...common],f.run,env,f.log);}
function measure(f) {main(['measure-dependencies',...common],f.run,{},f.log);}
function approved(f) {return f.output.find(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')).split('=')[1];}
function migrate(f,hash) {main(['migrate',...common,'--approved',hash,'--authorize','R649-EXPERIMENTAL-UP-AND-DOWN-ONLY'],f.run,{},f.log);}
const modes=f=>f.calls.filter(c=>c.args.includes('runtime.cjs')).map(c=>c.args.at(-1));
function compare(f,overrides={},cancelled,mode='compare-dependencies') {
  // Real audited bytes, small allowlist instead of copying the installation in
  // an orchestration double. Runtime performance is NOT measured by this test.
  const root=fs.realpathSync(path.resolve(__dirname,'../../medusa/node_modules'));
  const inventory=()=>{
    const files=Object.keys(require('./migration-source-lock.json')).map(p=>({p,size:fs.statSync(path.join(root,p)).size}));
    return {root,files,bytes:files.reduce((n,f)=>n+f.size,0)};
  };
  main([mode,...common],f.run,{},f.log,{inventory,batches:snapshotBatches,manifest:i=>{
    assert.ok(i.files.every(f=>/^[a-f0-9]{64}$/.test(f.hash)));return 'test-manifest';
  },...overrides},cancelled);
}

test('R6416 metrics separate wall operations, publish in-flight work and retain failed-operation evidence without paths',()=>{
  const output=[],shared=new Int32Array(new SharedArrayBuffer(16));let clock=0;
  const metrics=snapshotMetrics(s=>output.push(s),shared,()=>clock);
  metrics.stage('prepare-stream');
  for(const [index,name] of ['path','read','hash','manifest','write'].entries()) {
    metrics.time(name,()=>{
      assert.equal(Atomics.load(shared,0),3);assert.equal(Atomics.load(shared,1),index+1);
      clock+=(index+1)*1000;
    });
  }
  metrics.copied(7);
  assert.throws(()=>metrics.time('read',()=>{clock+=6000;throw Error('private-path');}),/private-path/);
  assert.equal(Atomics.load(shared,1),0);assert.equal(Atomics.load(shared,2),1);assert.equal(Atomics.load(shared,3),7);
  metrics.report('failed');
  assert.match(output.at(-1),/stage=prepare-stream state=failed elapsed_ms=21000 .*files=1 bytes=7 path_ms=1000 path_calls=1 read_ms=8000 read_calls=2 hash_ms=3000 hash_calls=1 manifest_ms=4000 manifest_calls=1 write_ms=5000 write_calls=1/);
  assert.ok(output.some(s=>s.includes('state=progress')));
  assert.ok(!output.some(s=>s.includes('private-path')));
});

test('R6416 shared telemetry remains readable while the worker is blocked in synchronous I/O',async()=>{
  const {Worker}=require('node:worker_threads');
  const shared=new Int32Array(new SharedArrayBuffer(20));
  const worker=new Worker(`
    const {workerData,parentPort}=require('node:worker_threads');
    const {snapshotMetrics}=require(workerData.module);
    const shared=new Int32Array(workerData.shared);
    const metrics=snapshotMetrics(()=>{},shared);metrics.stage('prepare-stream');
    metrics.time('read',()=>{parentPort.postMessage('blocked');Atomics.wait(shared,4,0,2000);});
  `,{eval:true,workerData:{module:path.join(__dirname,'migration-proof.cjs'),shared:shared.buffer}});
  const exited=new Promise((resolve,reject)=>{worker.once('error',reject);worker.once('exit',resolve);});
  try {
    await new Promise((resolve,reject)=>{worker.once('message',resolve);worker.once('error',reject);});
    assert.equal(Atomics.load(shared,0),3);assert.equal(Atomics.load(shared,1),2);
  } finally {Atomics.store(shared,4,1);Atomics.notify(shared,4);}
  assert.equal(await exited,0);
});

test('R6416 preparation budget starts after resources and remains 600000ms in both modes; expiry cleans owned resources',()=>{
  const original=Date.now;
  try {
    for(const mode of ['linux-preflight','compare-dependencies']) {
      let clock=1000000;Date.now=()=>clock;
      const f=fixture(),baseRun=f.run;
      f.run=(cmd,args,opt)=>{
        // This entire resource-creation delay precedes the preparation budget.
        if(args.includes('create') && args.includes('0:0'))clock+=600001;
        return baseRun(cmd,args,opt);
      };
      compare(f,{},undefined,mode);
      assert.ok(f.output.includes('R6416_BUDGET stage=start limit_ms=600000 inventory_included=false resources_included=false'));
      assert.ok(f.output.includes('R6416_BUDGET stage=end state=complete elapsed_ms=0 limit_ms=600000'));
      const g=fixture();let payloadReads=0;
      assert.throws(()=>compare(g,{batches:(i,send,limits)=>{
        clock+=600000;
        snapshotBatches(i,()=>payloadReads++,limits);
      }},undefined,mode),/total budget exceeded/);
      assert.equal(payloadReads,0);
      assert.ok(g.output.some(s=>s.startsWith('R6416_TIMING stage=prepare-stream state=failed')));
      assert.ok(g.output.includes('R6416_BUDGET stage=end state=failed elapsed_ms=600000 limit_ms=600000'));
      assert.equal(g.containers.size,0);assert.equal(g.volumes.size,0);assert.deepEqual(modes(g),[]);
      assert.ok(!g.calls.some(c=>c.args.includes('exec') && c.args.includes('-e')));
    }
  } finally {Date.now=original;}
});

test('R6416 manifests, source recheck and preparation failures clean up Linux preflight without migration',()=>{
  for(const stage of ['prepare','manifest','source-recheck']) {
    const f=fixture();let inventories=0;
    const overrides=stage==='prepare'?{batches:()=>{throw Error('Injected prepare failure');}}
      :stage==='manifest'?{manifest:()=>{throw Error('Injected manifest failure');}}
      :{inventory:()=>{
        if(++inventories>1)throw Error('Injected source-recheck failure');
        const root=fs.realpathSync(path.resolve(__dirname,'../../medusa/node_modules'));
        const files=Object.keys(require('./migration-source-lock.json')).map(p=>({p,size:fs.statSync(path.join(root,p)).size}));
        return {root,files,bytes:files.reduce((n,f)=>n+f.size,0)};
      }};
    assert.throws(()=>compare(f,overrides,undefined,'linux-preflight'),new RegExp(`Injected ${stage} failure`));
    assert.equal(f.containers.size,0);assert.equal(f.volumes.size,0);assert.deepEqual(modes(f),[]);
    assert.ok(f.output.includes('REUSSI: owned dependency volume absent.'));
  }
});

test('R6416 instrumentation keeps stream integrity and reports slow reads; stalled writes refuse and clean temporary files',()=>scratch(source=>scratch(target=>{
  const payload='module.exports=42';fs.writeFileSync(path.join(source,'a.js'),payload);
  const inventory=snapshotInventory(source),output=[];let clock=0;
  const metrics=snapshotMetrics(s=>output.push(s),undefined,()=>clock);metrics.stage('prepare-stream');
  const originalRead=fs.readFileSync;
  let transfer;
  try {
    fs.readFileSync=function(file,...args) {
      const b=originalRead.call(this,file,...args);if(file===path.join(source,'a.js'))clock+=6000;return b;
    };
    transfer=snapshotTransfer(inventory,snapshotBatches,()=>{},metrics);
  } finally {fs.readFileSync=originalRead;}
  try {
    metrics.report('complete');assert.match(output.at(-1),/files=1 bytes=17 .*read_ms=6000 read_calls=1/);
    assert.equal(streamReceiver(target,transfer.expected,transfer.file).status,0);
    assert.equal(fs.readFileSync(path.join(target,'a.js'),'utf8'),payload);
  } finally {transfer.cleanup();}
  const before=fs.readdirSync(os.tmpdir()).filter(p=>p.startsWith('r6414-transfer-')).sort();
  const originalWrite=fs.writeSync;
  try {
    fs.writeSync=()=>0;
    assert.throws(()=>snapshotTransfer(inventory),/stream write incomplete/);
  } finally {fs.writeSync=originalWrite;}
  assert.deepEqual(fs.readdirSync(os.tmpdir()).filter(p=>p.startsWith('r6414-transfer-')).sort(),before);
})));

test('R6416 partial writes preserve the complete hashed stream',()=>scratch(source=>scratch(target=>{
  fs.writeFileSync(path.join(source,'a.js'),'payload');
  const inventory=snapshotInventory(source),original=fs.writeSync;let transfer;
  try {
    fs.writeSync=function(fd,b,offset,length) {return original.call(this,fd,b,offset,Math.min(length,3));};
    transfer=snapshotTransfer(inventory);
  } finally {fs.writeSync=original;}
  try {
    assert.equal(streamReceiver(target,transfer.expected,transfer.file).status,0);
    assert.equal(fs.readFileSync(path.join(target,'a.js'),'utf8'),'payload');
  } finally {transfer.cleanup();}
})));

test('R6416 Linux preflight rehashes sources and refuses a same-size change after preparation',()=>scratch(source=>{
  const root=path.resolve(__dirname,'../../medusa/node_modules');
  const paths=Object.keys(require('./migration-source-lock.json'));
  for(const p of paths) {
    fs.mkdirSync(path.dirname(path.join(source,p)),{recursive:true});
    fs.writeFileSync(path.join(source,p),fs.readFileSync(path.join(root,p)));
  }
  const f=fixture();
  assert.throws(()=>compare(f,{inventory:()=>snapshotInventory(source),manifest:()=>{
    const file=path.join(source,paths[0]),b=fs.readFileSync(file);b[0]^=1;fs.writeFileSync(file,b);
    return 'test-manifest';
  }},undefined,'linux-preflight'),/Snapshot source identity changed/);
  assert.deepEqual(modes(f),[]);assert.equal(f.containers.size,0);assert.equal(f.volumes.size,0);
}));

test('Linux preflight uses the verified snapshot without performance comparison and cleans up; failures refuse migration',()=>{
  const f=fixture();compare(f,{},undefined,'linux-preflight');
  assert.deepEqual(modes(f),['preflight']);
  assert.equal(f.containers.size,0);assert.equal(f.volumes.size,0);
  assert.ok(!f.output.some(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')));
  const app=f.calls.find(c=>c.args.includes('create') && c.args.includes('1000:1000'));
  assert.ok(app.args.some(s=>/^type=volume,.*target=\/lab\/node_modules,readonly,volume-nocopy$/.test(s)));
  for(const patch of [{preexistingVolume:true},{copyFailure:true},{finalizeFailure:true},{writableSnapshot:true},{runtimeFailure:'preflight'}]) {
    const g=fixture(patch);assert.throws(()=>compare(g,{},undefined,'linux-preflight'));
    assert.ok(!modes(g).some(m=>['up','down'].includes(m)));
    if(!patch.writableSnapshot) {assert.equal(g.containers.size,0);assert.equal(g.volumes.size,0);}
  }
});

test('Linux comparison keeps baseline, verifies copy, mounts it read-only, preflights and removes owned volume, Docker doubles',()=>{
  const f=fixture({baselineTimeout:true});compare(f);
  assert.deepEqual(modes(f),['measure-dependencies','measure-dependencies','preflight']);
  assert.equal(f.containers.size,0);assert.equal(f.volumes.size,0);
  assert.ok(f.output.includes('R6412_COMPARE storage=windows-bind result=timeout-60s'));
  assert.ok(f.output.includes('REUSSI: owned dependency volume absent.'));
  assert.ok(!f.output.some(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')));
  const creates=f.calls.filter(c=>c.args.includes('create') && !c.args.includes('volume'));
  assert.equal(creates.length,4);
  const prep=creates.find(c=>c.args.includes('0:0'));
  assert.ok(prep.args.includes('--network=none') && prep.args.includes('--read-only'));
  assert.ok(!prep.args.some(s=>s.startsWith('type=bind')));
  const linux=creates.at(-1);
  assert.ok(linux.args.some(s=>/^type=volume,.*target=\/lab\/node_modules,readonly,volume-nocopy$/.test(s)));
  assert.ok(!linux.args.some(s=>s.includes('type=bind,source=') && s.includes('target=/lab/node_modules')));
  for(const call of f.calls) assert.equal(call.opt.timeout===60000 || call.opt.timeout===5000,true);
  const prepId='f'.repeat(64);
  const transfers=f.calls.filter(c=>c.args.includes('exec') && c.args.includes('-e'));
  assert.equal(transfers.length,1,'One preparation exec, independent of file/fragment count');
  assert.throws(()=>fs.fstatSync(transfers[0].opt.stdio[0]),/EBADF/,'Temporary stream descriptor closed');
  const prepRemoval=f.calls.findIndex(c=>c.args.includes('rm') && c.args.at(-1)===prepId);
  assert.ok(prepRemoval>=0 && prepRemoval<f.calls.indexOf(linux));
});

test('Linux comparison rejects preexisting/foreign volumes, copy failures and writable runtime storage, Docker doubles',()=>{
  for(const patch of [{preexistingVolume:true},{badVolumeLabel:true},{copyFailure:true},{finalizeFailure:true},{writableSnapshot:true},{volumeRemovalFailure:true},
    {runtimeFailure:'preflight'},{runtimeFailure:'measure-dependencies'}]) {
    const f=fixture(patch);assert.throws(()=>compare(f));
    assert.ok(!f.output.some(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')));
    if(patch.preexistingVolume) assert.equal(f.calls.filter(c=>c.args.includes('volume') && c.args.includes('create')).length,0);
    if(patch.badVolumeLabel) assert.equal(f.calls.filter(c=>c.args.includes('volume') && c.args.includes('rm')).length,0);
    if(patch.copyFailure || patch.finalizeFailure) {assert.deepEqual(modes(f),[]);assert.equal(f.volumes.size,0);assert.equal(f.containers.size,0);}
    if(patch.writableSnapshot) assert.deepEqual(modes(f),['measure-dependencies']);
    if(patch.volumeRemovalFailure) assert.ok(!f.output.includes('REUSSI: owned dependency volume absent.'));
    if(patch.runtimeFailure) {assert.equal(f.volumes.size,0);assert.equal(f.containers.size,0);}
  }
  assert.throws(()=>options(['compare-dependencies',...common,'--authorize','anything']));
  for(const extra of [{Driver:'foreign'},{Options:{device:'/business'}},{Scope:'global'},{Labels:{}}])
    assert.throws(()=>verifyVolume({Name:'n',Driver:'local',Scope:'local',Options:{},Labels:{'mvdw.r649.run':'x','mvdw.r6412.kind':'dependencies'},...extra},'n','x'));
});

function scratch(fn) {
  const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'r6412-')));
  try{return fn(dir);}finally{
    assert.ok(path.basename(dir).startsWith('r6412-') && path.dirname(dir)===fs.realpathSync(os.tmpdir()));
    fs.rmSync(dir,{recursive:true,force:true});
  }
}
test('snapshot checks size before payload copy, excludes hidden/secret/business/test files and rejects links',()=>scratch(root=>{
  for(const [p,b] of Object.entries({'pkg/index.js':'module.exports=1','pkg/package.json':'{}','pkg/.env':'SECRET',
    'pkg/credentials.json':'SECRET','pkg/tests/data.json':'SECRET','@dtc/backend/data.json':'BUSINESS','pkg/source.ts':'types'})) {
    fs.mkdirSync(path.dirname(path.join(root,p)),{recursive:true});fs.writeFileSync(path.join(root,p),b);
  }
  const inventory=snapshotInventory(root);
  assert.deepEqual(inventory.files.map(f=>f.p),['pkg/index.js','pkg/package.json']);
  assert.throws(()=>snapshotInventory(root,{bytes:1,files:50000,batchBytes:100}),/before copy/);
  const batches=[];snapshotBatches(inventory,b=>batches.push(b));assert.equal(batches.length,1);
  assert.equal(Buffer.from(batches[0][0].data,'base64').toString(),'module.exports=1');
  fs.symlinkSync(path.join(root,'pkg'),path.join(root,'escape'),'junction');
  assert.throws(()=>snapshotInventory(root),/link refused/);
  for(const p of ['../business/a.js','/business/a.js','pkg/@dtc/backend/a.js','pkg/.env.json','pkg/a\\b.js','pkg/credentials.json','C:/a.js','pkg/\n.js'])
    assert.equal(snapshotPath(p),false,p);
}));

test('snapshot receiver copies identical bytes exclusively, rejects tampering/traversal/symlinks and preexisting data',()=>scratch(root=>{
  const script=`(${snapshotReceiver.toString().replace('SNAPSHOT_PATH',snapshotPath.toString())})(${JSON.stringify(root)})`;
  const receive=input=>spawnSync(process.execPath,['-e',script],{input:JSON.stringify(input),encoding:'utf8',timeout:3000,windowsHide:true});
  const init=receive({initialize:true});assert.equal(init.status,0,init.stderr);
  assert.equal(receive({initialize:true}).status,1);
  const b=Buffer.from('module.exports=42'),item={p:'pkg/index.js',size:b.length,hash:crypto.createHash('sha256').update(b).digest('hex'),data:b.toString('base64')};
  for(const invalid of [{...item,p:'../business/a.js'},{...item,p:'pkg/.env.json'},{...item,hash:'0'.repeat(64)},{...item,size:1}])
    assert.equal(receive([invalid]).status,1);
  assert.equal(receive([item]).status,0);
  assert.deepEqual(fs.readFileSync(path.join(root,'pkg/index.js')),b);
  assert.equal(receive([item]).status,1,'Must not overwrite');
  fs.symlinkSync(path.join(root,'pkg'),path.join(root,'link'),'junction');
  assert.equal(receive([{...item,p:'link/other.js'}]).status,1);
  assert.ok(!fs.existsSync(path.join(root,'pkg/other.js')));
}));

function receiverAt(root) {
  const script=`(${snapshotReceiver.toString().replace('SNAPSHOT_PATH',snapshotPath.toString())})(${JSON.stringify(root)})`;
  return input=>spawnSync(process.execPath,['-e',script],{input:JSON.stringify(input),encoding:'utf8',timeout:5000,windowsHide:true});
}
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const finalRequest=i=>({finalize:{files:i.files.length,bytes:i.bytes,hash:digest(JSON.stringify(i.files))}});
function largeSnapshot(root) {
  const p='pkg/large.js',b=Buffer.alloc(8*1024*1024+137);
  for(let i=0;i<b.length;i++)b[i]=i%251;
  fs.mkdirSync(path.join(root,'pkg'));fs.writeFileSync(path.join(root,p),b);
  const inventory=snapshotInventory(root),batches=[];
  snapshotBatches(inventory,b=>batches.push(b));return {inventory,batches,b,p};
}

test('snapshot transfers an allowed file over 8 MiB in bounded fragments, checks final integrity and retains full manifest',()=>scratch(source=>scratch(target=>{
  const {inventory,batches,b,p}=largeSnapshot(source),receive=receiverAt(target);
  assert.equal(inventory.files.length,1);assert.equal(inventory.files[0].size,b.length);
  assert.equal(batches.length,2);assert.equal(batches[0][0].size,8*1024*1024);
  assert.equal(batches[1][0].offset,8*1024*1024);assert.equal(batches[1][0].fileHash,digest(b));
  assert.equal(receive({initialize:true}).status,0);
  for(const batch of batches) {
    assert.ok(batch.length<=512 && batch.reduce((n,f)=>n+f.size,0)<=8*1024*1024);
    const result=receive(batch);assert.equal(result.status,0,result.stderr);
  }
  assert.deepEqual(fs.readFileSync(path.join(target,p)),b);
  assert.equal(receive(finalRequest(inventory)).stdout,'SNAPSHOT_FINAL_OK');
  const file=snapshotManifest(inventory);
  try {
    assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),inventory.files);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(target,'.snapshot-manifest.jsonl'),'utf8')),inventory.files[0]);
  } finally {
    const dir=path.dirname(file);assert.equal(path.dirname(dir),os.tmpdir());assert.ok(path.basename(dir).startsWith('r6413-manifest-'));
    fs.rmSync(dir,{recursive:true,force:true});
  }
  fs.chmodSync(path.join(target,p),0o600);fs.writeFileSync(path.join(target,p),Buffer.alloc(b.length));
  assert.equal(receive(finalRequest(inventory)).status,1,'Final scan must detect persisted corruption');
})));

test('snapshot refuses skipped, interrupted, truncated or corrupted fragments and never finalizes an incomplete copy',()=>scratch(source=>{
  const {inventory,batches,p}=largeSnapshot(source);
  for(const scenario of ['skipped','interrupted','truncated','tampered','wrong-file-hash','wrong-path'])scratch(target=>{
    const receive=receiverAt(target);assert.equal(receive({initialize:true}).status,0);
    if(scenario==='skipped')assert.equal(receive(batches[1]).status,1);
    else {
      assert.equal(receive(batches[0]).status,0);
      if(scenario==='truncated')fs.truncateSync(path.join(target,'.snapshot-part'),1);
      if(scenario==='tampered') {
        const fd=fs.openSync(path.join(target,'.snapshot-part'),'r+');try{fs.writeSync(fd,Buffer.from([255]),0,1,0);}finally{fs.closeSync(fd);}
      }
      if(scenario!=='interrupted') {
        const next=structuredClone(batches[1]);
        if(scenario==='wrong-file-hash')next[0].fileHash='0'.repeat(64);
        if(scenario==='wrong-path')next[0].p='pkg/other.js';
        assert.equal(receive(next).status,1,scenario);
      }
    }
    assert.equal(receive(finalRequest(inventory)).status,1,scenario);
    assert.ok(!fs.existsSync(path.join(target,p)),scenario);
  });
}));

test('snapshot mixed batches retain inventory order and the 512-file cap across fragmented files',()=>scratch(source=>scratch(target=>{
  largeSnapshot(source);
  for(let i=0;i<513;i++)fs.writeFileSync(path.join(source,`a${String(i).padStart(3,'0')}.js`),'0');
  fs.writeFileSync(path.join(source,'z.js'),'1');
  const inventory=snapshotInventory(source),receive=receiverAt(target),batches=[];
  assert.equal(receive({initialize:true}).status,0);
  snapshotBatches(inventory,b=>{
    batches.push(b);assert.ok(b.length<=512 && b.reduce((n,f)=>n+f.size,0)<=8*1024*1024);
    const r=receive(b);assert.equal(r.status,0,r.stderr);
  });
  assert.equal(batches[0].length,512);assert.equal(batches[1].length,1);
  assert.equal(batches.filter(b=>Object.hasOwn(b[0],'offset')).length,2);
  assert.equal(receive(finalRequest(inventory)).stdout,'SNAPSHOT_FINAL_OK');
  assert.deepEqual(fs.readFileSync(path.join(target,'.snapshot-manifest.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s)),inventory.files);
})));

test('snapshot rejects source replacement, fragment secrets/traversal, forbidden links and unexpected final files',()=>scratch(source=>scratch(target=>{
  const {inventory,batches}=largeSnapshot(source),receive=receiverAt(target);
  assert.equal(receive({initialize:true}).status,0);
  for(const p of ['../business/a.js','pkg/.env.json','@dtc/backend/index.js','pkg/credentials.json','C:/a.js'])
    assert.equal(receive([{...batches[0][0],p}]).status,1,p);
  fs.symlinkSync(source,path.join(target,'escape'),'junction');
  assert.equal(receive([{...batches[0][0],p:'escape/large.js'}]).status,1);
  fs.symlinkSync(path.join(source,'missing'),path.join(target,'dangling.js'),'junction');
  assert.equal(receive([{...batches[0][0],p:'dangling.js'}]).status,1,'Dangling destination link refused');
  for(const batch of batches)assert.equal(receive(batch).status,0);
  fs.writeFileSync(path.join(target,'unexpected.js'),'0');
  assert.equal(receive(finalRequest(inventory)).status,1);
  fs.renameSync(path.join(source,'pkg'),path.join(source,'original'));
  fs.symlinkSync(path.join(source,'original'),path.join(source,'pkg'),'junction');
  assert.throws(()=>snapshotBatches(inventory,()=>assert.fail('Source link must not send bytes')),/link\/path changed/);
})));

test('snapshot global byte/count caps refuse before Docker or payload transfer; receiver also enforces both caps',()=>scratch(source=>scratch(target=>{
  fs.writeFileSync(path.join(source,'a.js'),'1234');fs.writeFileSync(path.join(source,'b.js'),'56');
  for(const limits of [{bytes:5,files:50000},{bytes:320*1024*1024,files:1}]) {
    assert.throws(()=>snapshotInventory(source,limits),/files=2 bytes=6/);
    const f=fixture();assert.throws(()=>compare(f,{inventory:()=>snapshotInventory(source,limits)}),/before copy/);
    assert.equal(f.calls.length,0,'Cap refusal must not inspect/create/remove any Docker resource');
  }
  const receive=receiverAt(target);assert.equal(receive({initialize:true}).status,0);
  const b=Buffer.from('x'),item={p:'pkg/a.js',size:1,hash:digest(b),data:b.toString('base64')};
  assert.equal(receive([{...item,offset:0,totalSize:320*1024*1024+1}]).status,1);
  for(const state of [{files:0,bytes:320*1024*1024,active:null},{files:50000,bytes:0,active:null}]) {
    fs.writeFileSync(path.join(target,'.snapshot-state.json'),JSON.stringify(state));
    assert.equal(receive([item]).status,1);
    assert.ok(!fs.existsSync(path.join(target,item.p)));
  }
})));

test('interrupted fragment orchestration removes only created disposable identities and never runs Medusa',()=>{
  const f=fixture();
  assert.throws(()=>compare(f,{batches:(inventory,send)=>{
    snapshotBatches(inventory,send);throw Error('Injected transfer interruption');
  }}),/transfer interruption/);
  assert.deepEqual(modes(f),[]);assert.equal(f.containers.size,0);assert.equal(f.volumes.size,0);
  const removed=f.calls.filter(c=>c.args.includes('rm') && !c.args.includes('volume'));
  assert.deepEqual(removed.map(c=>c.args.at(-1)),['f'.repeat(64),'e'.repeat(64),'d'.repeat(64)]);
  assert.ok(!f.calls.some(c=>c.args.includes('rm') && c.args.includes(business)));
  assert.ok(f.output.includes('REUSSI: owned dependency volume absent.'));
});

function streamReceiver(root,expected,file,scriptPrefix='') {
  const script=scriptPrefix+`(${snapshotReceiver.toString().replace('SNAPSHOT_PATH',snapshotPath.toString())})(${JSON.stringify(root)},${JSON.stringify(expected)})`;
  const input=fs.openSync(file,'r');
  try {return spawnSync(process.execPath,['-e',script],{stdio:[input,'pipe','pipe'],encoding:'utf8',timeout:5000,windowsHide:true});}
  finally {fs.closeSync(input);}
}
function streamFrame(metadata,payload=Buffer.alloc(0)) {
  const b=Buffer.from(JSON.stringify(metadata)),prefix=Buffer.alloc(4);prefix.writeUInt32BE(b.length);
  return Buffer.concat([prefix,b,payload]);
}
test('grouped binary stream transfers multiple batches and a large file in one process with persisted integrity',()=>scratch(source=>scratch(target=>{
  const {b,p}=largeSnapshot(source);
  for(let i=0;i<513;i++)fs.writeFileSync(path.join(source,`a${String(i).padStart(3,'0')}.js`),'0');
  const inventory=snapshotInventory(source),transfer=snapshotTransfer(inventory);
  const started=Date.now();
  try {
    assert.equal(transfer.frames,4);
    assert.ok(transfer.bytes<inventory.bytes+128*1024,'Binary framing does not base64-expand the payload');
    const result=streamReceiver(target,transfer.expected,transfer.file);
    assert.equal(result.status,0,result.stderr);assert.equal(result.stdout,'SNAPSHOT_FINAL_OK');
    assert.deepEqual(fs.readFileSync(path.join(target,p)),b);
    assert.deepEqual(fs.readFileSync(path.join(target,'.snapshot-manifest.jsonl'),'utf8').trim().split('\n').map(JSON.parse),inventory.files);
    assert.match(result.stderr,/R6414_TRANSFER stage=verify /);assert.match(result.stderr,/R6414_TRANSFER stage=verified /);
    console.log(`R6414_TEST files=${inventory.files.length} bytes=${inventory.bytes} frames=${transfer.frames} receiver_ms=${Date.now()-started}`);
  } finally {transfer.cleanup();assert.ok(!fs.existsSync(transfer.file));assert.ok(!fs.existsSync(path.dirname(transfer.file)));}
})));

test('grouped stream rejects traversal, absolute paths, duplicates, links and nonempty destinations',()=>scratch(source=>{
  fs.writeFileSync(path.join(source,'a.js'),'payload');
  const inventory=snapshotInventory(source),b=fs.readFileSync(path.join(source,'a.js'));
  const item={p:'a.js',size:b.length,hash:digest(b)};
  for(const scenario of ['../escape.js','/absolute.js','C:/absolute.js','pkg/../../escape.js','@dtc/backend/index.js',
    'pkg/.env.json','pkg/secret.json','duplicate','link','nonempty'])scratch(target=>{
    const expected={files:1,bytes:b.length,hash:digest(JSON.stringify([item]))};
    let bytes;
    if(scenario==='duplicate')bytes=streamFrame([item,item],Buffer.concat([b,b]));
    else bytes=streamFrame([{...item,p:['link','nonempty'].includes(scenario)?'a.js':scenario}],b);
    const file=path.join(source,'malformed.bin');fs.writeFileSync(file,Buffer.concat([bytes,streamFrame({finalize:expected})]));
    let prefix='';
    if(scenario==='nonempty')fs.writeFileSync(path.join(target,'foreign.js'),'untouched');
    if(scenario==='link')prefix=`const original=require('node:fs').writeFileSync;require('node:fs').writeFileSync=function(p,...args){const r=original.call(this,p,...args);if(p.endsWith('.snapshot-manifest.jsonl'))this.symlinkSync(${JSON.stringify(source)},${JSON.stringify(path.join(target,'a.js'))},'junction');return r;};`;
    assert.equal(streamReceiver(target,expected,file,prefix).status,1,scenario);
    assert.deepEqual(fs.readFileSync(path.join(source,'a.js')),b);
    if(scenario==='nonempty')assert.equal(fs.readFileSync(path.join(target,'foreign.js'),'utf8'),'untouched');
    assert.ok(!fs.existsSync(path.join(target,'escape.js')));
  });
}));

test('grouped stream refuses truncation, corruption, added/missing files, metadata tampering and trailing data',()=>scratch(source=>{
  fs.writeFileSync(path.join(source,'a.js'),'first');fs.writeFileSync(path.join(source,'b.js'),'second');
  const inventory=snapshotInventory(source),transfer=snapshotTransfer(inventory);
  try {
    const original=fs.readFileSync(transfer.file),firstHeader=original.readUInt32BE(),offset=4+firstHeader;
    for(const scenario of ['truncated','corrupted','missing','added','manifest','trailing','header-cap','payload-cap','link-header','preexisting-data'])scratch(target=>{
      let bytes=Buffer.from(original),prefix='';
      if(scenario==='truncated')bytes=bytes.subarray(0,offset+2);
      if(scenario==='corrupted')bytes[offset]^=255;
      if(scenario==='trailing')bytes=Buffer.concat([bytes,Buffer.from([1])]);
      if(scenario==='header-cap')bytes.writeUInt32BE(1024*1024+1);
      if(scenario==='payload-cap')bytes=streamFrame([{p:'a.js',size:8*1024*1024+1,hash:digest('x')}]);
      if(scenario==='link-header')bytes=streamFrame([{p:'a.js',size:1,hash:digest('x'),type:'symlink',linkname:'../business'}],Buffer.from('x'));
      if(scenario==='missing')bytes=streamFrame({finalize:transfer.expected});
      if(scenario==='manifest')bytes=Buffer.concat([original.subarray(0,offset+inventory.bytes),streamFrame({finalize:{...transfer.expected,hash:'0'.repeat(64)}})]);
      if(scenario==='added') {
        const extra={p:'added.js',size:1,hash:digest('x')};
        const end=4+firstHeader+inventory.bytes;
        bytes=Buffer.concat([original.subarray(0,end),streamFrame([extra],Buffer.from('x')),original.subarray(end)]);
      }
      // Alter disk after writing but before final scan, rather than only wire bytes.
      if(scenario==='preexisting-data')prefix=`const fs=require('node:fs'),write=fs.appendFileSync;fs.appendFileSync=function(p,...a){const r=write.call(this,p,...a);if(p.endsWith('.snapshot-manifest.jsonl')){this.chmodSync(${JSON.stringify(path.join(target,'a.js'))},0o600);this.writeFileSync(${JSON.stringify(path.join(target,'a.js'))},'other');}return r;};`;
      const file=path.join(source,'malformed.bin');fs.writeFileSync(file,bytes);
      const result=streamReceiver(target,transfer.expected,file,prefix);
      assert.equal(result.status,1,scenario);assert.doesNotMatch(result.stdout,/SNAPSHOT_FINAL_OK/,scenario);
    });
  } finally {transfer.cleanup();}
}));

test('grouped stream enforces deadline and global caps; interruption removes only owned temporary stream',()=>scratch(source=>scratch(target=>{
  fs.writeFileSync(path.join(source,'a.js'),'payload');
  const inventory=snapshotInventory(source),transfer=snapshotTransfer(inventory);
  try {
    const result=streamReceiver(target,transfer.expected,transfer.file,'let ticks=0;Date.now=()=>ticks++*60001;');
    assert.equal(result.status,1);assert.doesNotMatch(result.stdout,/SNAPSHOT_FINAL_OK/);
    const item={p:'large.js',size:1,hash:digest('x'),offset:0,totalSize:320*1024*1024+1};
    const file=path.join(source,'cap.bin');fs.writeFileSync(file,streamFrame([item],Buffer.from('x')));
    scratch(empty=>assert.equal(streamReceiver(empty,transfer.expected,file).status,1));
    const foreign=path.join(source,'foreign.bin');fs.writeFileSync(foreign,'untouched');
    const before=fs.readdirSync(os.tmpdir()).filter(p=>p.startsWith('r6414-transfer-')).sort();
    assert.throws(()=>snapshotTransfer(inventory,(i,send)=>{
      send([{p:'a.js',size:7,hash:digest('payload'),data:Buffer.from('payload')}]);
      throw Error('Injected mid-stream failure');
    }),/mid-stream failure/);
    assert.deepEqual(fs.readdirSync(os.tmpdir()).filter(p=>p.startsWith('r6414-transfer-')).sort(),before,'Failed producer removes its stream directory');
    assert.equal(fs.readFileSync(foreign,'utf8'),'untouched');
  } finally {transfer.cleanup();}
})));

test('grouped transfer failure, timeout and cancellation close input and remove only owned Docker resources',()=>{
  for(const scenario of ['failure','timeout','cancel']) {
    const f=fixture(),baseRun=f.run;let stop=false,input;
    f.run=(cmd,args,opt)=>{
      if(args.includes('exec') && args.includes('-e')) {
        input=opt.stdio[0];assert.ok(fs.fstatSync(input).isFile());
        if(scenario==='cancel')stop=true;
        if(scenario==='timeout')return {status:null,error:{code:'ETIMEDOUT'},stderr:'secret'};
        if(scenario==='failure')return {status:1,stderr:'secret'};
      }
      return baseRun(cmd,args,opt);
    };
    assert.throws(()=>compare(f,{},()=>stop),scenario==='cancel'?/cancelled/:/failed\/blocked\/timed out/);
    assert.throws(()=>fs.fstatSync(input),/EBADF/);
    assert.deepEqual(modes(f),[]);assert.equal(f.volumes.size,0);assert.equal(f.containers.size,0);
    assert.ok(f.output.includes('REUSSI: owned dependency volume absent.'));
    assert.ok(!f.calls.some(c=>c.args.includes('rm') && c.args.includes(business)));
    assert.ok(!f.output.some(s=>s.includes('secret')));
  }
});

test('grouped comparison keeps one Docker transfer across many frames and refuses cancellation before copy',()=>{
  const f=fixture();
  compare(f,{batches:(inventory,send,limits)=>snapshotBatches(inventory,send,{...limits,batchFiles:1})});
  const prepared=f.output.find(s=>s.startsWith('R6414_SNAPSHOT stage=prepared'));
  assert.ok(Number(prepared.match(/frames=(\d+)/)[1])>1);
  assert.equal(f.calls.filter(c=>c.args.includes('exec') && c.args.includes('-e')).length,1);
  const g=fixture();let stop=false;
  assert.throws(()=>compare(g,{batches:(inventory,send,limits)=>{
    stop=true;snapshotBatches(inventory,send,limits);
  }},()=>stop),/cancelled/);
  assert.equal(g.calls.filter(c=>c.args.includes('exec') && c.args.includes('-e')).length,0);
  assert.equal(g.containers.size,0);assert.equal(g.volumes.size,0);
});

test('grouped installed SWC selector under simulated Linux refuses missing native variants without loading Windows binaries',()=>{
  const root=path.resolve(__dirname,'../../medusa/node_modules');
  const source=fs.readFileSync(path.join(root,'@swc/core/binding.js'),'utf8');
  for(const libc of ['glibc','musl']) {
    const requested=[];
    assert.throws(()=>require('node:vm').runInNewContext(source,{
      process:{platform:'linux',arch:'x64',env:{}},module:{exports:{}},
      require:p=>{
        if(p==='fs')return {readFileSync:()=>libc==='musl'?'musl':'GNU libc'};
        requested.push(p);const error=Error('Missing Linux binding');error.code='MODULE_NOT_FOUND';throw error;
      }
    }),/Failed to load native binding/);
    assert.ok(requested.includes(`@swc/core-linux-x64-${libc==='musl'?'musl':'gnu'}`));
    assert.ok(requested.every(p=>!p.includes('win32')));
  }
  // Installed platform metadata proves these payloads are not Linux binaries.
  for(const name of ['@swc/core-win32-x64-msvc','@rollup/rollup-win32-x64-msvc','@msgpackr-extract/msgpackr-extract-win32-x64'])
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,name,'package.json'))).os,['win32']);
});

test('grouped stream cleanup refuses a replaced foreign file and never deletes it',()=>scratch(source=>{
  fs.writeFileSync(path.join(source,'a.js'),'payload');
  const transfer=snapshotTransfer(snapshotInventory(source));
  const saved=path.join(path.dirname(transfer.file),'owned.bin');
  fs.renameSync(transfer.file,saved);fs.writeFileSync(transfer.file,'foreign');
  try {
    assert.throws(()=>transfer.cleanup(),/file identity changed; removal refused/);
    assert.equal(fs.readFileSync(transfer.file,'utf8'),'foreign');assert.ok(fs.existsSync(saved));
  } finally {
    fs.unlinkSync(transfer.file);fs.renameSync(saved,transfer.file);transfer.cleanup();
  }
}));

test('grouped CLI supervisor rejects missing explicit identity before Docker or inventory',()=>{
  const result=spawnSync(process.execPath,[path.join(__dirname,'migration-proof.cjs'),'compare-dependencies'],
    {encoding:'utf8',timeout:3000,windowsHide:true});
  assert.equal(result.status,1,result.error?.code);
  assert.match(result.stderr,/BLOQUE: Explicit Docker context required/);
  assert.doesNotMatch(result.stdout,/stage=inventory|REUSSI/);
});
test('static audit uses no Docker or Medusa process',()=>{
  let n=0; main(['static'],()=>{n++;},{},()=>{}); assert.equal(n,0); assert.ok(Object.keys(audit()).length>30);
});
test('explicit selections and separate migration authorization fail closed',()=>{
  for(const a of [[],['preflight'],['migrate',...common],['migrate',...common,'--approved','a'.repeat(64)],
    ['preflight',...common,'--authorize','anything'],['static','--context','desktop-linux']]) assert.throws(()=>options(a));
  const f=fixture(); assert.throws(()=>preflight(f,{DOCKER_HOST:'tcp://business'}),/override/); assert.equal(f.calls.length,0);
});
test('endpoint, Engine and image environment mismatch refuse before create',()=>{
  for(const p of [{remote:true},{engine:'changed'},{imageSecret:true}]) {
    const f=fixture(p); assert.throws(()=>preflight(f)); assert.ok(!f.calls.some(c=>c.args.includes('create')));
  }
});
test('official PostgreSQL image LLVM dependency variable accepted; PGDATA mismatch and unknown env still refused',()=>{
  const allowed=fixture({pgLlvmDeps:true}); preflight(allowed);
  assert.equal(allowed.containers.size,0);
  assert.equal(approved(allowed).length,64);
  for(const p of [{badPgdata:true},{imageSecret:true,pgLlvmDeps:true}]) {
    const rejected=fixture(p);
    assert.throws(()=>preflight(rejected),/Unexpected PostgreSQL image environment\/data directory/);
    assert.ok(!rejected.calls.some(c=>c.args.includes('create')));
  }
});
test('preflight only: clean client/runtime env, network none, no ports/pull, owned cleanup',()=>{
  const f=fixture();preflight(f,{DATABASE_URL:'business-secret',NODE_OPTIONS:'--require=business',STRIPE_API_KEY:'business'});
  assert.deepEqual(modes(f),['preflight']); assert.equal(f.containers.size,0); assert.equal(approved(f).length,64);
  for(const c of f.calls) { assert.equal(c.opt.env.DATABASE_URL,undefined); assert.equal(c.opt.env.STRIPE_API_KEY,undefined);assert.equal(c.opt.env.NODE_OPTIONS,undefined); }
  const creates=f.calls.filter(c=>c.args.includes('create')); assert.equal(creates.length,2);
  assert.ok(creates[0].args.includes('--network=none'));
  assert.ok(creates[1].args.includes('/lab/node_modules/@dtc:ro'));
  for(const c of creates) { assert.ok(c.args.includes('--pull=never')); assert.ok(!c.args.includes('--publish')); }
  const runtime=f.calls.find(c=>c.args.includes('runtime.cjs'));
  assert.ok(runtime.args.find(s=>s.startsWith('DATABASE_URL=')).endsWith('default_transaction_read_only%3Don'));
  assert.ok(runtime.args.find(s=>s.startsWith('R649_DENY_IPS=')).includes('172.20.0.5'));
  const removed=f.calls.filter(c=>c.args.includes('rm')); assert.equal(removed.length,2);
  for (const call of removed) {
    assert.deepEqual(call.args.slice(2,5), ['rm','--force','--volumes']);
    assert.ok(/^[de]{64}$/.test(call.args.at(-1)), 'Deletion must use a full created ID');
    assert.ok(!call.args.some(x=>/prune|volume rm|system rm/.test(x)), 'No global cleanup');
  }
  assert.equal(removed[0].args.at(-1),'e'.repeat(64)); assert.equal(removed[1].args.at(-1),'d'.repeat(64));
});
test('migration remains disabled even with an old reviewed hash and explicit authorization',()=>{
  const a=fixture();preflight(a); const hash=approved(a);
  const b=fixture();assert.throws(()=>migrate(b,hash),/Migration disabled/);
  assert.equal(b.calls.length,0);assert.deepEqual(modes(b),[]);
});
test('runtime failure stops before migration and still cleans owned resources; no approval hash',()=>{
  const f=fixture({runtimeFailure:'preflight'});assert.throws(()=>preflight(f),/failed/);
  assert.deepEqual(modes(f),['preflight']);assert.equal(f.containers.size,0);assert.ok(!f.output.some(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')));
  assert.equal(f.calls.filter(c=>c.args.includes('rm') && c.args.includes('--volumes')).length, 2);
});
test('identity/port/workspace mask mismatch refuses both runtime and deletion',()=>{
  for(const p of [{badLabel:true},{published:true},{maskLeak:true},{unexpectedVolume:true}]) {const f=fixture(p);assert.throws(()=>preflight(f));assert.deepEqual(modes(f),[]);assert.ok(!f.calls.some(c=>c.args.includes('rm')));}
});
test('uncertain creation never removes by name; cleanup failure never reports successful preflight',()=>{
  const f=fixture({createFailure:true});assert.throws(()=>preflight(f),/Creation unconfirmed/);assert.ok(!f.calls.some(c=>c.args.includes('rm')));
  const g=fixture({cleanupFailure:true});assert.throws(()=>preflight(g));assert.ok(!g.output.some(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')));
  assert.ok(g.calls.some(c=>c.args.includes('rm') && c.args.includes('--volumes')));
});
test('bind and storage identity reject foreign, writable, duplicate or persistent mounts',()=>{
  assert.ok(sameBindSource('/run/desktop/mnt/host/c/Project/deps','C:\\Project\\deps'));
  assert.ok(!sameBindSource('/other/c/Project/deps','C:\\Project\\deps'));
  const spec={id:'id',name:'name',nonce:'nonce',image:'image',network:'none',role:'pg',mounts:[{type:'tmpfs',dst:'/var/lib/postgresql/data'}]};
  const c={Id:'id',Name:'/name',Image:'image',Config:{Image:'image',Labels:{'mvdw.r649.run':'nonce'}},HostConfig:{NetworkMode:'none',Tmpfs:{'/var/lib/postgresql/data':''}},NetworkSettings:{Networks:{none:{}}},Mounts:[{Type:'volume',Destination:'/var/lib/postgresql/data'}]};
  assert.throws(()=>verifyContainer(c,spec),/mount/);
});
test('real installed configuration and migration contract, offline; SQL collection is mocked, never applied',()=>{
  const script=`
    const net=require('node:net'); net.Socket.prototype.connect=function(){throw Error('Network forbidden in offline test')};
    const assert=require('node:assert/strict'); const root=${JSON.stringify(path.join(__dirname,'migration-lab'))};
    process.chdir(root); process.env.DATABASE_URL='postgresql://r649_test:offline@127.0.0.1:5432/r649_offline';
    const cfg=require(root+'/medusa-config.js');
    const {ModulesDefinition,MedusaModule}=require('@medusajs/modules-sdk');
    const {configManager}=require('@medusajs/framework/config');
    configManager.loadConfig({projectConfig:cfg,baseDir:root});
    const {MedusaAppLoader}=require('@medusajs/framework');
    const merged=new MedusaAppLoader().mergeDefaultModules(cfg.modules);
    assert.deepEqual(Object.entries(merged).filter(([,v])=>v!==false).map(([k])=>k),['r649Probe']);
    for(const k of Object.keys(ModulesDefinition))assert.equal(merged[k],false);
    assert.deepEqual(cfg.plugins,[]);assert.deepEqual(cfg.modules.r649Probe.options,{});
    const probe=require(root+'/probe');assert.equal(typeof probe.service,'function');assert.equal(probe.loaders,undefined);
    const {Migration20261104000000:M}=require(root+'/probe/migrations/Migration20261104000000.js');
    (async()=>{
    const app=await new MedusaAppLoader().load({migrationOnly:true,registerInContainer:false});
    assert.deepEqual(Object.keys(app.modules),['r649Probe']);
    assert.deepEqual(MedusaModule.getLoadedModules().map(m=>Object.keys(m)[0]),['r649Probe']);
    assert.deepEqual(MedusaModule.getCustomLinks(),[]);
    const sql=[];const fake={addSql:s=>sql.push(s)};await M.prototype.up.call(fake);await M.prototype.down.call(fake);
    assert.equal(sql.length,3);assert.ok(sql[0].startsWith('create table "r649_migration_probe"'));
    assert.ok(sql[1].includes('medusa-native-r649'));assert.equal(sql[2],'drop table "r649_migration_probe";');
    await app.onApplicationPrepareShutdown();await app.onApplicationShutdown();})()
      .then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)});
  `;
  const env={NODE_PATH:path.resolve(__dirname,'../../medusa/node_modules'),NODE_ENV:'production'};
  for(const k of ['SystemRoot','WINDIR','PATH','Path','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
  const r=spawnSync(process.execPath,['-e',script],{env,encoding:'utf8',timeout:20000,windowsHide:true});
  assert.equal(r.status,0,r.stderr || r.error?.message);
});

// Diagnostic-only regression coverage: no guard is loosened by the new messages.
test('diagnostic: stopped container reports exact running-state failure',()=>{
  const c={Id:'id',Name:'/name',Image:'image',Config:{Image:'image',Labels:{'mvdw.r649.run':'nonce'}},
    State:{Running:false},HostConfig:{NetworkMode:'none',PortBindings:{},Tmpfs:{'/var/lib/postgresql/data':''}},
    NetworkSettings:{Networks:{none:{}}},Mounts:[{Type:'tmpfs',Destination:'/var/lib/postgresql/data',RW:true}]};
  const spec={id:'id',name:'name',nonce:'nonce',image:'image',network:'none',role:'pg',
    mounts:[{type:'tmpfs',dst:'/var/lib/postgresql/data'}]};
  assert.doesNotThrow(()=>verifyContainer(c,spec,false));
  assert.throws(()=>verifyContainer(c,spec,true),/not running after start/);
  c.State.Running=true;
  assert.doesNotThrow(()=>verifyContainer(c,spec,true,
    '7 4 0:34 / /var/lib/postgresql/data rw,relatime - tmpfs tmpfs rw'));
});
test('diagnostic: absent tmpfs Mounts demands live proof while running',()=>{
  const c={Id:'id',Name:'/name',Image:'image',Config:{Image:'image',Labels:{'mvdw.r649.run':'nonce'}},
    State:{Running:true},HostConfig:{NetworkMode:'none',PortBindings:{},Tmpfs:{'/var/lib/postgresql/data':''}},
    NetworkSettings:{Networks:{none:{}}},Mounts:[]};
  const spec={id:'id',name:'name',nonce:'nonce',image:'image',network:'none',role:'pg',
    mounts:[{type:'tmpfs',dst:'/var/lib/postgresql/data'}]};
  assert.doesNotThrow(()=>verifyContainer(c,spec,false));
  assert.throws(()=>verifyContainer(c,spec,true),/Live mountinfo unavailable/);
  assert.doesNotThrow(()=>verifyContainer(c,spec,true,
    '7 4 0:34 / /var/lib/postgresql/data rw,relatime - tmpfs tmpfs rw'));
  assert.throws(()=>verifyContainer(c,spec,true,
    '7 4 0:34 / /var/lib/postgresql/data rw,relatime - ext4 dev rw'),/Live tmpfs missing\/incorrect/);
});
test('realistic Docker --tmpfs omission is accepted only with kernel tmpfs proof',()=>{
  const f=fixture({tmpfsOmitted:true});preflight(f);
  assert.equal(f.containers.size,0);
  assert.equal(approved(f).length,64);
  assert.equal(f.calls.filter(c=>c.args.includes('/proc/self/mountinfo')).length,4);
});
test('wrong or missing kernel tmpfs causes refusal and owned cleanup',()=>{
  for(const patch of [{tmpfsOmitted:true,missingLiveTmpfs:true},{tmpfsOmitted:true,wrongLiveFs:true},
    {tmpfsOmitted:true,badMaskWrite:true}]){
    const f=fixture(patch);
    assert.throws(()=>preflight(f),/Live tmpfs missing\/incorrect/);
    assert.equal(f.containers.size,0);
    assert.ok(!f.output.some(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')));
    assert.ok(f.calls.some(c=>c.args.includes('rm') && c.args.includes('--volumes')));
  }
});

// Diagnostic-only tests: Docker stderr may contain credentials, so report
// exclusively classified failure facts, never raw captured output.
test('diagnostic: simulated isolated Node runtime exit reports step and status without leaking stderr',()=>{
  const f=fixture();
  const real=f.run;
  f.run=(cmd,args,opt)=>{
    if(args.includes('runtime.cjs')) return {status:1,stderr:Buffer.from('SECRET_DB_PASSWORD=must-not-leak')};
    return real(cmd,args,opt);
  };
  assert.throws(()=>preflight(f),e=>e.message.includes('step=medusa-runtime') &&
    e.message.includes('failure=exit-1') && !e.message.includes('SECRET_DB_PASSWORD'));
  assert.equal(f.containers.size,0);
  assert.ok(!f.output.some(x=>x.startsWith('PREFLIGHT_REVIEW_SHA256=')));
});
test('diagnostic: simulated runtime stage, timeout and OCI failure are classified only',()=>{
  for(const failure of [
    {result:{status:1,stderr:Buffer.from('BLOQUE: runtime stage initialize-container failed; no automatic retry.')},key:'stage=initialize-container'},
    {result:{status:null,error:{code:'ETIMEDOUT'},stderr:Buffer.from('sensitive connection string')},key:'failure=timeout-60s'},
    {result:{status:1,stderr:Buffer.from('OCI runtime exec failed: sensitive detail')},key:'class=oci-exec'}
  ]) {
    const f=fixture(),real=f.run;
    f.run=(cmd,args,opt)=> args.includes('runtime.cjs') ? failure.result : real(cmd,args,opt);
    assert.throws(()=>preflight(f),e=>e.message.includes('step=medusa-runtime') &&
      e.message.includes(failure.key) && !e.message.includes('sensitive'));
    assert.equal(f.containers.size,0);
  }
});

test('runtime checkpoints survive CLI timeout; unrecognized diagnostics and secrets stay private',()=>{
  const f=fixture(),real=f.run;
  f.run=(cmd,args,opt)=> {
    if(!args.includes('runtime.cjs')) return real(cmd,args,opt);
    f.calls.push({cmd,args,opt});
    return {
    status:null,error:{code:'ETIMEDOUT'},stderr:Buffer.from([
      'library error postgresql://secret:password@business/db',
      'R6410_RUNTIME stage=boot elapsed_ms=0',
      'R6410_RUNTIME stage=dependencies-medusa-loaders elapsed_ms=2100',
      'R6410_RUNTIME stage=secret elapsed_ms=3',
      'R6410_RUNTIME stage=postgres-connect elapsed_ms=4 secret',
      'BLOQUE: runtime stage secret failed; code=password; no automatic retry.'
    ].join('\n'))
    };
  };
  assert.throws(()=>preflight(f),e=>e.message.includes('failure=timeout-60s') &&
    e.message.includes('last=dependencies-medusa-loaders, elapsed-ms=2100') &&
    !/secret|password|business/.test(e.message));
  assert.deepEqual(f.output.filter(s=>s.startsWith('RUNTIME_PROGRESS')), [
    'RUNTIME_PROGRESS stage=boot elapsed_ms=0',
    'RUNTIME_PROGRESS stage=dependencies-medusa-loaders elapsed_ms=2100'
  ]);
  assert.equal(f.containers.size,0);
  assert.ok(!f.output.some(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')));
  assert.equal(f.calls.find(c=>c.args.includes('runtime.cjs')).opt.timeout,60000);
});

test('runtime connection error keeps original stage/code even after shutdown checkpoints',()=>{
  const f=fixture(),real=f.run;
  f.run=(cmd,args,opt)=> args.includes('runtime.cjs') ? {
    status:1,stderr:Buffer.from('BLOQUE: runtime stage postgres-connect failed; code=28P01; no automatic retry.\n'+
      'R6410_RUNTIME stage=shutdown-container elapsed_ms=500\npostgresql://secret')
  } : real(cmd,args,opt);
  assert.throws(()=>preflight(f),e=>e.message.includes('stage=postgres-connect, code=28P01') &&
    e.message.includes('last=shutdown-container') && !e.message.includes('secret'));
  assert.equal(f.containers.size,0);
});

test('dependency measurement preserves the guarded containers; no preflight, migration or approval',()=>{
  const f=fixture(); measure(f);
  assert.deepEqual(modes(f),['measure-dependencies']);
  assert.equal(f.containers.size,0);
  assert.ok(f.output.includes(profileLine()));
  assert.ok(!f.output.some(s=>s.startsWith('PREFLIGHT_REVIEW_SHA256=')));
  const runtime=f.calls.find(c=>c.args.includes('runtime.cjs'));
  assert.equal(runtime.opt.timeout,60000);
  assert.ok(runtime.args.find(s=>s.startsWith('DATABASE_URL=')).endsWith('default_transaction_read_only%3Don'));
  assert.equal(f.calls.filter(c=>c.args.includes('/proc/self/mountinfo')).length,4);
  assert.equal(f.calls.filter(c=>c.args.includes('rm') && c.args.includes('--volumes')).length,2);
  assert.throws(()=>options(['measure-dependencies',...common,'--approved','a'.repeat(64)]));
  for(const patch of [{badLabel:true},{maskLeak:true},{missingLiveTmpfs:true},{wrongLiveFs:true}]) {
    const blocked=fixture(patch); assert.throws(()=>measure(blocked));
    assert.deepEqual(modes(blocked),[]);
  }
});

test('dependency measurement timeout preserves numeric partial evidence, filters secrets and cleans',()=>{
  const f=fixture(),real=f.run;
  f.run=(cmd,args,opt)=>args.includes('runtime.cjs') ? {
    status:null,error:{code:'ETIMEDOUT'},stderr:Buffer.from([
      'R6410_RUNTIME stage=dependencies-profile elapsed_ms=100',profileLine('partial'),
      profileLine('partial')+' postgresql://secret',profileLine('partial',{cpu_ms:'secret'}),
      'R6411_PATH entry=utils relative=@medusajs/utils/dist/index.js',
      'R6411_PATH entry=utils relative=@dtc/backend/secret.json',
      'R6411_PATH entry=utils relative=@medusajs/utils/dist/index.js secret'
    ].join('\n'))
  } : real(cmd,args,opt);
  assert.throws(()=>measure(f),/timeout-60s.*last=dependencies-profile/);
  assert.deepEqual(f.output.filter(s=>s.startsWith('R6411')), [profileLine('partial'),
    'R6411_PATH entry=utils relative=@medusajs/utils/dist/index.js']);
  assert.equal(f.containers.size,0);
  assert.ok(!f.output.some(s=>/secret|PREFLIGHT_REVIEW_SHA256/.test(s)));
});

test('dependency measurement requires complete evidence and suppresses successful library stdout',()=>{
  for(const stderr of ['',profileLine('partial'),profileLine('complete',{refused:1}),
    profileLine('complete',{cache_modules:0}),profileLine().replace(' cpu_ms=10',' elapsed_ms=10')]) {
    const f=fixture(),real=f.run;
    f.run=(cmd,args,opt)=>args.includes('runtime.cjs') ? {status:0,stderr:Buffer.from(stderr)} : real(cmd,args,opt);
    assert.throws(()=>measure(f),/measurement incomplete/); assert.equal(f.containers.size,0);
  }
  const f=fixture(),real=f.run;
  f.run=(cmd,args,opt)=>args.includes('runtime.cjs') ? {
    status:0,stderr:Buffer.from(profileLine()),stdout:Buffer.from('postgresql://secret')
  } : real(cmd,args,opt);
  measure(f); assert.ok(!f.output.some(s=>s.includes('secret')));
});

// Execute the actual runtime file in child processes with FS/network/Medusa
// doubles. No Docker, SQL or installed migration command runs. The deadline
// alone is accelerated; real process exit is checked despite an open interval.
function runtimeChild(scenario) {
  const script=`
    const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
    const {EventEmitter}=require('node:events');
    const scenario=${JSON.stringify(scenario)};
    const measuring=scenario.startsWith('measure-');
    const nonce='a'.repeat(32),password='b'.repeat(64);
    const url='postgresql://r649_test:'+password+'@127.0.0.1:5432/r649_'+nonce+'?options='+encodeURIComponent('-c default_transaction_read_only=on');
    const event=name=>fs.writeSync(1,'TEST_CLOSE '+name+'\\n');
    const fail=code=>Object.assign(Error('secret connection string'),{code});
    const pg={client:{config:{connection:{connectionString:url}}},
      raw:async sql=>{
        assert.ok(!measuring,'Measurement must never execute SQL');
        if(scenario==='query-error')throw fail('ECONNRESET');
        if(sql.includes('pg_tables'))return {rows:[]};
        if(sql.includes('current_database'))return {rows:[{db:'r649_'+nonce,usr:'r649_test',ro:'on'}]};
        if(sql.includes('pg_proc'))return {rows:[{n:0}]};
        throw Error('Unexpected SQL');
      },destroy:async()=>{event('postgres');if(scenario==='shutdown-hang')await new Promise(()=>{});}};
    const cfg={projectConfig:{databaseUrl:url},plugins:[],modules:{native:false,r649Probe:{options:{}}}};
    const container={resolve:k=>k==='config'?cfg:pg,dispose:async()=>event('container')};
    class MedusaAppLoader {
      mergeDefaultModules(){return cfg.modules;}
      prepareSharedResourcesAndDeps(){return {sharedResourcesConfig:{database:{clientUrl:url}}};}
      async load(){return {modules:{r649Probe:{}},
        onApplicationPrepareShutdown:async()=>{event('prepare');if(scenario==='shutdown-error')throw fail('EROFS');},
        onApplicationShutdown:async()=>event('modules')};}
    }
    const mocks={
      'node:fs':{writeSync:fs.writeSync,existsSync:()=>true,realpathSync:p=>p,
        readdirSync:p=>p==='/sys/class/net'?['lo']:p.endsWith('/migrations')?['Migration20261104000000.js']:[],
        readFileSync:p=>p==='/proc/net/route'?'header\\n':JSON.stringify({version:'2.19.0'})},
      'node:path':require('node:path').posix,'node:assert/strict':assert,
      'node:net':{isIP:require('node:net').isIP,connect:({host})=>{
        const s=new EventEmitter();s.destroy=()=>{};s.setTimeout=()=>{};
        queueMicrotask(()=>s.emit(host==='127.0.0.1'?'connect':'error'));return s;}},
      '@medusajs/framework/utils':{ContainerRegistrationKeys:{CONFIG_MODULE:'config',PG_CONNECTION:'pg'},
        ModulesSdkUtils:{loadDatabaseConfig:()=>({clientUrl:url})}},
      '@medusajs/modules-sdk':{ModulesDefinition:{native:{}},MedusaModule:{
        getLoadedModules:()=>[{r649Probe:{}}],getCustomLinks:()=>[],
        getModuleResolutions:()=>({resolutionPath:'/lab/app/probe/index.js',options:{}})}},
      '@medusajs/framework':{MedusaAppLoader},
      '/lab/node_modules/@medusajs/medusa/dist/loaders':{initializeContainer:async(dir,opt)=>{
        assert.equal(dir,'/lab/app');assert.deepEqual(opt,{skipDbConnection:true});return container;}},
      '@medusajs/framework/database':{pgConnectionLoader:async()=>{
        if(scenario==='connect-error')throw fail('28P01');
        if(scenario==='connect-hang')await new Promise(()=>{});return pg;}}
    };
    const resolved={
      '@medusajs/framework/utils':'@medusajs/framework/dist/utils/index.js',
      '@medusajs/utils':'@medusajs/utils/dist/index.js',
      '@medusajs/modules-sdk':'@medusajs/modules-sdk/dist/index.js',
      '@medusajs/framework':'@medusajs/framework/dist/index.js',
      '/lab/node_modules/@medusajs/medusa/dist/loaders':'@medusajs/medusa/dist/loaders/index.js'
    };
    const mockFs=mocks['node:fs'];
    let loading=false;
    const realpath=p=>scenario==='measure-link' && loading && p.endsWith('/utils/dist/index.js')
      ? '/business/secret.js' : p;
    realpath.native=realpath; mockFs.realpathSync=realpath;
    const moduleDouble={
      _resolveFilename:p=>scenario==='measure-outside' ? '/business/secret.js' : '/lab/node_modules/'+resolved[p],
      _load(p){
        loading=true;
        const filename=moduleDouble._resolveFilename(p);
        mockFs.realpathSync.native(filename);
        mockFs.readFileSync(filename);
        moduleDouble.prototype._compile('',filename);
        fakeRequire.cache[filename]={};
        return {};
      },
      prototype:{_compile(text,filename){
        if(scenario==='measure-error')throw fail('MODULE_NOT_FOUND');
        if(scenario==='measure-env')mockFs.readFileSync('/lab/node_modules/pkg/.env');
        if(filename.includes('/framework/'))moduleDouble._load('@medusajs/utils');
      }},isBuiltin:()=>false
    };
    const originals=[moduleDouble._load,moduleDouble._resolveFilename,moduleDouble.prototype._compile,
      mockFs.readFileSync,mockFs.realpathSync];
    mocks['node:module']=moduleDouble;
    const fakeRequire=p=>{
      if(measuring && p==='@medusajs/framework/utils')return moduleDouble._load(p);
      if(measuring && ['@medusajs/modules-sdk','@medusajs/framework',
        '/lab/node_modules/@medusajs/medusa/dist/loaders','@medusajs/framework/database'].includes(p))
        throw Error('Measurement must not load or initialize other Medusa entrypoints');
      assert.ok(Object.hasOwn(mocks,p),'Unexpected dependency '+p);return mocks[p];
    };
    fakeRequire.cache={};
    fakeRequire.resolve=p=>measuring && resolved[p] ? '/lab/node_modules/'+resolved[p] : '/lab/node_modules/'+p+'/index.js';
    process.on('exit',()=>assert.deepEqual([moduleDouble._load,moduleDouble._resolveFilename,
      moduleDouble.prototype._compile,mockFs.readFileSync,mockFs.realpathSync],originals,'Hooks must be restored'));
    const runtimeProcess={argv:['node','runtime.cjs',measuring?'measure-dependencies':'preflight'],cwd:()=>'/lab/app',versions:{node:'22.23.2'},
      hrtime:process.hrtime,cpuUsage:process.cpuUsage,exit:code=>process.exit(code),env:{DATABASE_URL:url,R649_NONCE:nonce,R649_DENY_IPS:'["1.1.1.1","169.254.169.254"]'}};
    setInterval(()=>{},1000);
    const execute=vm.runInThisContext('(function(require,process,setTimeout,clearTimeout){'+
      fs.readFileSync(${JSON.stringify(path.join(__dirname,'migration-lab/runtime.cjs'))},'utf8')+'\\n})');
    execute(fakeRequire,runtimeProcess,(fn,ms)=>{assert.equal(ms,55000);return setTimeout(fn,100);},clearTimeout);
  `;
  return spawnSync(process.execPath,['-e',script],{encoding:'utf8',timeout:3000,windowsHide:true});
}

test('runtime measurement loads only utils, partitions counters and restores hooks, offline doubles',()=>{
  const r=runtimeChild('measure-success');
  assert.equal(r.status,0,r.stderr || r.error?.message);
  assert.match(r.stdout,/REUSSI runtime measure-dependencies/);
  assert.doesNotMatch(r.stdout,/TEST_CLOSE/);
  assert.doesNotMatch(r.stderr,/stage=(initialize-container|postgres-connect|partial-module-load)/);
  const line=r.stderr.split('\n').find(s=>s.startsWith('R6411_IMPORT state=complete'));
  assert.ok(line);
  const values=Object.fromEntries(line.split(' ').slice(2).map(s=>s.split('=').map((v,i)=>i?Number(v):v)));
  assert.equal(values.loads,2); assert.equal(values.reads,2); assert.equal(values.resolves,2);
  assert.equal(values.compiled,2); assert.equal(values.cache_modules,2); assert.equal(values.refused,0);
  assert.equal(values.realpaths,2);
  assert.ok(['resolve','read','realpath','compile_self','loader','guard'].reduce((sum,k)=>sum+values[k+'_ms'],0)<=values.elapsed_ms);
  assert.equal(r.stderr.split('\n').filter(s=>s.startsWith('R6411_PATH')).length,5);
});

test('runtime measurement rejects outside paths, nested links and env reads; restores hooks on import failure',()=>{
  for(const scenario of ['measure-outside','measure-link','measure-env','measure-error']) {
    const r=runtimeChild(scenario);
    assert.equal(r.status,1,r.stderr || r.error?.message);
    assert.match(r.stderr,/runtime stage dependencies-profile failed/);
    assert.match(r.stderr,/R6411_IMPORT state=failed /);
    assert.doesNotMatch(r.stderr,/secret|business|postgresql:\/\//);
    assert.doesNotMatch(r.stdout,/REUSSI runtime|TEST_CLOSE/);
    if(scenario!=='measure-error') assert.match(r.stderr,/ refused=1 /);
  }
});

test('dependency profiler accepts the real installed utils graph offline, without Medusa initialization',()=>{
  const script=`
    const fs=require('node:fs'),assert=require('node:assert/strict'),Module=require('node:module');
    require('node:net').Socket.prototype.connect=function(){throw Error('Offline import: network forbidden')};
    const source=fs.readFileSync(${JSON.stringify(path.join(__dirname,'migration-lab/runtime.cjs'))},'utf8');
    const begin=source.indexOf('function measureDependencies('),end=source.indexOf('async function reachable(');
    assert.ok(begin>0 && end>begin);
    const profile=new Function('require','process','fs','need',source.slice(begin,end)+';return measureDependencies')(
      require,process,fs,(ok,message)=>assert.ok(ok,message));
    const original=[Module._load,Module._resolveFilename,Module.prototype._compile,fs.readFileSync,fs.realpathSync];
    profile(${JSON.stringify(path.resolve(__dirname,'../../medusa/node_modules')+path.sep)});
    assert.deepEqual([Module._load,Module._resolveFilename,Module.prototype._compile,fs.readFileSync,fs.realpathSync],original);
  `;
  const env={NODE_PATH:path.resolve(__dirname,'../../medusa/node_modules'),NODE_ENV:'production',MEDUSA_DISABLE_TELEMETRY:'true'};
  for(const k of ['SystemRoot','WINDIR','PATH','Path','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
  const r=spawnSync(process.execPath,['-e',script],{env,encoding:'utf8',timeout:10000,windowsHide:true});
  assert.equal(r.status,0,r.error?.code || 'Installed utils profiling failed; raw dependency output withheld');
  assert.match(r.stderr,/R6411_IMPORT state=complete .* refused=0 cache_modules=[1-9]\d*/);
});

test('Linux snapshot allowlist covers actual installed preflight imports offline, without initialization or SQL',()=>{
  const script=`
    const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),Module=require('node:module');
    require('node:net').Socket.prototype.connect=function(){throw Error('Offline: network forbidden')};
    const {snapshotPath}=require(${JSON.stringify(path.join(__dirname,'migration-proof.cjs'))});
    const root=fs.realpathSync(${JSON.stringify(path.resolve(__dirname,'../../medusa/node_modules'))})+path.sep;
    const original=Module._resolveFilename;
    Module._resolveFilename=function(...args){
      const p=original.apply(this,args);
      if(!Module.isBuiltin(p)) {
        assert.ok(p.startsWith(root),'Outside installed dependency root');
        assert.ok(snapshotPath(p.slice(root.length).replaceAll('\\\\','/')),'Required runtime file excluded: '+p.slice(root.length));
      }
      return p;
    };
    for(const p of ['@medusajs/framework/utils','@medusajs/modules-sdk','@medusajs/framework',
      '@medusajs/framework/database',root+'@medusajs/medusa/dist/loaders'])require(p);
  `;
  const env={NODE_PATH:path.resolve(__dirname,'../../medusa/node_modules'),NODE_ENV:'production',MEDUSA_DISABLE_TELEMETRY:'true'};
  for(const k of ['SystemRoot','WINDIR','PATH','Path','TEMP','TMP'])if(process.env[k])env[k]=process.env[k];
  const r=spawnSync(process.execPath,['-e',script],{env,encoding:'utf8',timeout:10000,windowsHide:true});
  // Only the assertion's relative package path is safe to surface on failure.
  const excluded=r.stderr?.match(/Required runtime file excluded: [^\r\n]+/);
  assert.equal(r.status,0,excluded?.[0] || r.error?.code || 'Installed entrypoint check failed; raw output withheld');
});

test('runtime success closes every resource and exits with an open handle, offline doubles',()=>{
  const r=runtimeChild('success');
  assert.equal(r.status,0,r.stderr || r.error?.message);
  assert.deepEqual(r.stdout.match(/TEST_CLOSE \w+/g),[
    'TEST_CLOSE prepare','TEST_CLOSE modules','TEST_CLOSE container','TEST_CLOSE postgres']);
  assert.match(r.stdout,/REUSSI runtime preflight/);
  assert.match(r.stderr,/stage=complete/);
});

test('runtime connection/query errors close available resources and exit without secrets, offline doubles',()=>{
  for(const [scenario,stage,code,closed] of [
    ['connect-error','postgres-connect','28P01',['container']],
    ['query-error','schema-inventory','ECONNRESET',['container','postgres']]
  ]) {
    const r=runtimeChild(scenario);
    assert.equal(r.status,1,r.stderr || r.error?.message);
    assert.match(r.stderr,new RegExp('runtime stage '+stage+' failed; code='+code));
    assert.deepEqual(r.stdout.match(/TEST_CLOSE \w+/g),closed.map(s=>'TEST_CLOSE '+s));
    assert.doesNotMatch(r.stderr,/secret|postgresql:\/\//);
    assert.doesNotMatch(r.stdout,/REUSSI runtime/);
  }
});

test('runtime shutdown failure attempts remaining cleanup and never reports success, offline doubles',()=>{
  const r=runtimeChild('shutdown-error');
  assert.equal(r.status,1,r.stderr || r.error?.message);
  assert.match(r.stderr,/stage shutdown-prepare failed; code=EROFS/);
  assert.deepEqual(r.stdout.match(/TEST_CLOSE \w+/g),[
    'TEST_CLOSE prepare','TEST_CLOSE modules','TEST_CLOSE container','TEST_CLOSE postgres']);
  assert.doesNotMatch(r.stdout,/REUSSI runtime/);
});

test('runtime deadline terminates a stuck connection or shutdown, offline accelerated timer',()=>{
  for(const [scenario,stage] of [['connect-hang','postgres-connect'],['shutdown-hang','shutdown-postgres']]) {
    const r=runtimeChild(scenario);
    assert.equal(r.status,124,r.stderr || r.error?.message);
    assert.match(r.stderr,new RegExp('runtime stage '+stage+' failed; code=ETIMEDOUT'));
    assert.doesNotMatch(r.stdout,/REUSSI runtime/);
  }
});
