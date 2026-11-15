'use strict';
// R6.4.14. Standalone experiment; reuses R6.3's nonce/identity/tmpfs/cleanup pattern.
// No Compose, existing database, export, restore, engine-active or business config.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const lab = path.join(__dirname,'migration-lab');
const deps = path.resolve(__dirname,'../../medusa/node_modules');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
function need(ok, message) { if (!ok) throw Error(message); }
const assets = ['medusa-config.js','probe/index.js','probe/migrations/Migration20261104000000.js','runtime.cjs'];
function options(args) {
  const o = {mode:args[0]};
  need(['static','identify','measure-dependencies','compare-dependencies','linux-preflight','preflight','migrate'].includes(o.mode), 'Mode: static | identify | measure-dependencies | compare-dependencies | linux-preflight | preflight | migrate');
  const keys = ['context','endpoint','engine','node-image','approved','authorize'];
  for(let i=1;i<args.length;i+=2) {
    const k = args[i].slice(2);
    need(args[i] === `--${k}` && keys.includes(k) && args[i+1] && !o[k], 'Unknown/duplicate/missing argument');
    o[k] = args[i+1];
  }
  if(o.mode === 'static') { need(Object.keys(o).length === 1,'Static mode takes no Docker arguments'); return o; }
  need(/^[\w.-]+$/.test(o.context || ''), 'Explicit Docker context required');
  if(o.mode === 'identify') { need(Object.keys(o).length===2,'Identify takes only --context'); return o; }
  need(['npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine'].includes(o.endpoint), 'Explicit recognized local endpoint required');
  need(o.engine && !/\s/.test(o.engine), 'Explicit expected Engine ID required');
  need(/^node:22(?:\.\d+\.\d+)?-(bookworm-slim|alpine)$/.test(o['node-image'] || ''), 'Explicit existing local Node 22 image required; no pull/build');
  if(o.mode === 'migrate') {
    need(/^[a-f0-9]{64}$/.test(o.approved || '') && o.authorize === 'R649-EXPERIMENTAL-UP-AND-DOWN-ONLY', 'Reviewed preflight hash AND specific up/down authorization required');
  } else need(!o.approved && !o.authorize,'Read-only modes cannot authorize a migration');
  return o;
}
function audit() {
  const locked = require('./migration-source-lock.json');
  const evidence = {};
  for(const [file, expected] of Object.entries(locked)) {
    const b = fs.readFileSync(path.join(deps,file));
    need(sha(b) === expected, `Installed source changed: ${file}; re-audit required`);
    evidence[file] = expected;
  }
  for(const name of ['medusa','framework','modules-sdk','utils','cli'])
    need(JSON.parse(fs.readFileSync(path.join(deps,`@medusajs/${name}/package.json`))).version === '2.19.0','Medusa 2.19.0 required');
  // npm workspaces contain a junction back to the BUSINESS backend. Do not
  // expose it through the otherwise read-only dependencies bind mount.
  const dependencyRoot=fs.realpathSync(deps);
  const businessBackend=fs.realpathSync(path.resolve(deps,'../apps/backend'));
  const packageLinks=[];
  function checkPackageLink(relative) {
    const target=fs.realpathSync(path.join(deps,relative));
    if(target!==dependencyRoot && !target.startsWith(dependencyRoot+path.sep)) {
      need(relative==='@dtc/backend' && target===businessBackend,'Unmasked external dependency junction; creation refused');
      packageLinks.push([relative,target]);
    }
  }
  for(const e of fs.readdirSync(deps,{withFileTypes:true})) {
    if(e.isSymbolicLink()) checkPackageLink(e.name);
    else if(e.isDirectory() && e.name.startsWith('@')) for(const p of fs.readdirSync(path.join(deps,e.name),{withFileTypes:true}))
      if(p.isSymbolicLink()) checkPackageLink(`${e.name}/${p.name}`);
  }
  need(fs.lstatSync(path.join(deps,'@dtc')).isDirectory() && !fs.lstatSync(path.join(deps,'@dtc')).isSymbolicLink(),'Workspace mask mountpoint must be a regular directory');
  evidence.maskedWorkspaceLinks=sha(JSON.stringify(packageLinks));
  function files(dir, prefix='') {
    return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
      need(!e.isSymbolicLink(), 'Experimental asset symlink refused');
      return e.isDirectory() ? files(path.join(dir,e.name),`${prefix}${e.name}/`) : [`${prefix}${e.name}`];
    });
  }
  need(JSON.stringify(files(lab).sort()) === JSON.stringify([...assets].sort()),'Unexpected lab file (.env/scripts/links/source prohibited)');
  for(const f of assets) evidence[`lab/${f}`] = sha(fs.readFileSync(path.join(lab,f)));
  evidence.runner = sha(fs.readFileSync(__filename));
  evidence.lock = sha(fs.readFileSync(path.join(__dirname,'migration-source-lock.json')));
  return evidence;
}
// Kernel mountinfo is the live proof of --tmpfs mounts. Docker Engine may
// report --tmpfs in HostConfig.Tmpfs while omitting it from container.Mounts.
// Do not mistake that omission for a volume or accept HostConfig alone.
function checkLiveTmpfs(mountinfo, expectedMounts) {
  need(typeof mountinfo==='string' && mountinfo.length>0,
    'Live mountinfo unavailable; tmpfs cannot be verified');
  const entries=mountinfo.split(/\r?\n/).filter(Boolean).flatMap(line=>{
    const parts=line.split(' - ');
    if(parts.length!==2) return [];
    const left=parts[0].trim().split(/\s+/), right=parts[1].trim().split(/\s+/);
    if(left.length<6 || right.length<1) return [];
    return [{dest:left[4],options:left[5].split(','),fs:right[0]}];
  });
  for(const mount of expectedMounts.filter(m=>m.type==='tmpfs')) {
    const found=entries.filter(e=>e.dest===mount.dst);
    need(found.length===1 && found[0].fs==='tmpfs'
      && found[0].options.includes(mount.ro?'ro':'rw'),
      `Live tmpfs missing/incorrect: ${mount.dst}`);
  }
}
function verifyContainer(c, spec, running=false, mountinfo) {
  const {id,name,nonce,image,network,mounts} = spec;
  need(c.Id===id && c.Name===`/${name}` && c.Image===image && c.Config.Image===image
    && c.Config.Labels?.['mvdw.r649.run']===nonce, 'Disposable container identity mismatch');
  if(running) need(c.State?.Running===true, 'Disposable container is not running after start');
  need(c.HostConfig.NetworkMode===network && !c.HostConfig.Privileged && !c.HostConfig.PublishAllPorts
    && Object.keys(c.HostConfig.PortBindings || {}).length===0
    && !(c.HostConfig.CapAdd || []).length && !(c.HostConfig.Devices || []).length
    && !(c.HostConfig.ExtraHosts || []).length
    && (spec.role==='pg' || spec.role==='prepare' ? JSON.stringify(Object.keys(c.NetworkSettings.Networks || {}))==='["none"]'
      : Object.keys(c.NetworkSettings.Networks || {}).length===0), 'Unexpected network, ports, device or privileges');
  const actual = (c.Mounts || []).map(m=>({type:m.Type,dst:m.Destination,src:m.Type==='bind'?m.Source:undefined,name:m.Name,rw:m.RW}));
  for(const m of actual) {
    const expected = mounts.find(x=>x.dst===m.dst);
    need(expected && m.type===expected.type && (!expected.ro || !m.rw)
      && (m.type!=='bind' || (!m.rw && sameBindSource(m.src,expected.src))), 'Unexpected mount/storage');
    if(m.type==='volume') need(m.name===expected.name && m.rw===!expected.ro,'Unexpected dependency volume identity/access');
  }
  // Before start, Docker may omit tmpfs from Mounts; inspect HostConfig as well.
  need(actual.filter(m=>m.type==='bind').length === mounts.filter(m=>m.type==='bind').length
    && actual.filter(m=>m.type==='volume').length === mounts.filter(m=>m.type==='volume').length
    && JSON.stringify(Object.keys(c.HostConfig.Tmpfs || {}).sort()) === JSON.stringify(mounts.filter(m=>m.type==='tmpfs').map(m=>m.dst).sort())
    && actual.filter(m=>m.type==='tmpfs').length <= mounts.filter(m=>m.type==='tmpfs').length, 'Missing/duplicate or persistent mount');
  // Docker's container.Mounts is not exhaustive for --tmpfs on every Engine.
  // The expected bind mounts are still required there; live kernel mountinfo
  // proves ALL tmpfs mounts really exist and retain the expected ro/rw mode.
  if(running) checkLiveTmpfs(mountinfo,mounts);
  if(spec.role==='app') need(c.HostConfig.ReadonlyRootfs && c.Config.User==='1000:1000'
    && (c.HostConfig.CapDrop || []).includes('ALL')
    && (c.HostConfig.SecurityOpt || []).includes('no-new-privileges')
    && c.HostConfig.Tmpfs['/lab/node_modules/@dtc']==='ro', 'Runtime security/workspace mask settings differ');
  if(spec.role==='prepare') need(c.HostConfig.ReadonlyRootfs && c.Config.User==='0:0'
    && (c.HostConfig.CapDrop || []).includes('ALL')
    && (c.HostConfig.SecurityOpt || []).includes('no-new-privileges')
    && mounts.length===1 && mounts[0].type==='volume' && mounts[0].dst==='/snapshot',
    'Snapshot preparation security differs');
}
function sameBindSource(actual, expected) {
  if(actual===expected) return true;
  // Docker Desktop may report its exact host-side translation of a Windows bind.
  // Do not accept arbitrary prefixes/suffixes or another directory with this name.
  const m=expected.match(/^([A-Za-z]):[\\/](.*)$/);
  if(!m) return false;
  const tail=`${m[1].toLowerCase()}/${m[2].replaceAll('\\','/')}`;
  return actual===`/run/desktop/mnt/host/${tail}` || actual===`/host_mnt/${tail}`;
}
// Only installed runtime assets, never the repository or workspace junction.
// Two passes: metadata/size BEFORE reading payloads; each copied byte is hashed.
const snapshotLimits={bytes:320*1024*1024,files:50000,batchBytes:8*1024*1024,batchFiles:512};
// Numeric shared telemetry lets the existing supervisor report a synchronous
// operation still in flight. Timings are exclusive wall time, NOT proof of disk
// wait: CPU/elapsed are reported separately (AV/cache/scheduling need local data).
const snapshotPhases=['audit','inventory','resources','prepare-stream','transfer-and-verify','stream-cleanup','manifest','source-recheck','runtime','cleanup'];
const snapshotOperations=['idle','path','read','hash','manifest','write','docker'];
function snapshotMetrics(log=()=>{},shared,now=()=>Number(process.hrtime.bigint())/1e6) {
  let phase='audit',start=now(),last=start,files=0,bytes=0,cpu=process.cpuUsage();
  let totals=Object.fromEntries(snapshotOperations.slice(1).map(k=>[k,0]));
  let counts={...totals};
  const set=(i,n)=>{if(shared)Atomics.store(shared,i,n);};
  function report(state='progress') {
    const elapsed=now()-start,used=process.cpuUsage(cpu),cpuMs=(used.user+used.system)/1000;
    log(`R6416_TIMING stage=${phase} state=${state} elapsed_ms=${Math.round(elapsed)} cpu_ms=${Math.round(cpuMs)} non_cpu_ms=${Math.round(Math.max(0,elapsed-cpuMs))} files=${files} bytes=${bytes} ${Object.entries(totals).map(([k,v])=>`${k}_ms=${Math.round(v)} ${k}_calls=${counts[k]}`).join(' ')}`);
    last=now();
  }
  return {
    stage(name) {
      need(snapshotPhases.includes(name),'Unknown snapshot metric stage');
      phase=name;start=now();last=start;cpu=process.cpuUsage();files=0;bytes=0;
      totals=Object.fromEntries(snapshotOperations.slice(1).map(k=>[k,0]));
      counts={...totals};
      set(0,snapshotPhases.indexOf(name));set(1,0);set(2,0);set(3,0);
    },
    time(name,fn) {
      const index=snapshotOperations.indexOf(name);need(index>0,'Unknown snapshot metric operation');
      set(1,index);const before=now();
      try {return fn();} finally {totals[name]+=now()-before;counts[name]++;set(1,0);if(now()-last>=5000)report();}
    },
    copied(size) {files++;bytes+=size;set(2,files);set(3,bytes);},
    report
  };
}
function snapshotPath(p) {
  return typeof p==='string' && p.length<1024 && !/[\\:\x00-\x1f\x7f]/.test(p)
    && p.split('/').every(s=>s && s!=='.' && s!=='..' && !s.startsWith('.') && s!=='@dtc'
      && !/^(?:tests?|__tests__|fixtures?|__fixtures__|examples?|docs?|coverage)$/i.test(s)
      && !/(?:secret|credential|private[-_]?key).*\.json$/i.test(s))
    && /\.(?:[cm]?js|json|node)$/.test(p);
}
function snapshotInventory(root=deps,limits=snapshotLimits) {
  need(!fs.lstatSync(root).isSymbolicLink(),'Snapshot root link refused');
  root=fs.realpathSync(root);
  const files=[];let bytes=0;
  function walk(dir,rel='') {
    for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))) {
      const p=rel+e.name;
      // Exclusions are not traversed, dereferenced, read or copied.
      if(e.name.startsWith('.') || e.name==='@dtc'
        || /^(?:tests?|__tests__|fixtures?|__fixtures__|examples?|docs?|coverage)$/i.test(e.name)
        || /(?:secret|credential|private[-_]?key).*\.json$/i.test(e.name)) continue;
      need(!e.isSymbolicLink(),'Snapshot dependency link refused');
      const full=path.join(dir,e.name);
      need(fs.realpathSync(full)===full,'Snapshot canonical path differs');
      if(e.isDirectory()) walk(full,p+'/');
      else {
        need(e.isFile(),'Snapshot special file refused');
        if(!snapshotPath(p)) continue;
        const stat=fs.statSync(full);
        bytes+=stat.size;files.push({p,size:stat.size});
      }
    }
  }
  walk(root);
  need(bytes<=limits.bytes && files.length<=limits.files,
    `Snapshot size/count cap exceeded before copy: files=${files.length} bytes=${bytes} cap_files=${limits.files} cap_bytes=${limits.bytes}`);
  return {root,files,bytes};
}
function snapshotBatches(inventory,send,limits=snapshotLimits) {
  need(inventory.bytes<=limits.bytes && inventory.files.length<=limits.files,'Snapshot size/count cap exceeded before copy');
  let batch=[],bytes=0;
  const time=(name,fn)=>limits.metrics?limits.metrics.time(name,fn):fn();
  const checkpoint=limits.checkpoint || (()=>{});
  for(const file of inventory.files) {
    checkpoint();
    if(batch.length && (bytes+file.size>limits.batchBytes || batch.length>=limits.batchFiles)) {
      send(batch);batch=[];bytes=0;
    }
    const full=path.join(inventory.root,file.p);
    time('path',()=>need(snapshotPath(file.p) && fs.realpathSync(full)===full && !fs.lstatSync(full).isSymbolicLink(), 'Snapshot source link/path changed'));
    if(file.size>limits.batchBytes) {
      const fd=time('read',()=>fs.openSync(full,'r')),hash=crypto.createHash('sha256');
      try {
        time('path',()=>need(fs.fstatSync(fd).isFile() && fs.fstatSync(fd).size===file.size,'Snapshot source size changed'));
        for(let offset=0;offset<file.size;) {
          checkpoint();
          time('path',()=>need(fs.realpathSync(full)===full && !fs.lstatSync(full).isSymbolicLink(),'Snapshot source link/path changed'));
          const b=Buffer.alloc(Math.min(limits.batchBytes,file.size-offset));
          let read=0;
          while(read<b.length) {
            checkpoint();
            const n=time('read',()=>fs.readSync(fd,b,read,b.length-read,offset+read));
            need(n>0,'Snapshot source incomplete');read+=n;
          }
          time('hash',()=>hash.update(b));
          const last=offset+b.length===file.size;
          if(last) {
            time('path',()=>need(fs.fstatSync(fd).size===file.size,'Snapshot source size changed'));
            file.hash=time('hash',()=>hash.digest('hex'));
          }
          send([{p:file.p,size:b.length,hash:time('hash',()=>sha(b)),data:limits.binary?b:b.toString('base64'),offset,totalSize:file.size,
            ...(last?{fileHash:file.hash}:{})}]);
          offset+=b.length;
        }
        limits.metrics?.copied(file.size);
      } finally {time('read',()=>fs.closeSync(fd));}
      continue;
    }
    const b=time('read',()=>fs.readFileSync(full));
    need(b.length===file.size,'Snapshot source size changed');
    file.hash=time('hash',()=>sha(b));batch.push({p:file.p,size:b.length,hash:file.hash,data:limits.binary?b:b.toString('base64')});bytes+=b.length;
    limits.metrics?.copied(b.length);
  }
  if(batch.length) send(batch);
}
// Serialized into env -i node in the verified, network-none preparation
// container. No package code executes here, and no source bind is mounted.
function snapshotReceiver(root='/snapshot',expectedManifest) {
  const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
  const need=(ok,message)=>{if(!ok)throw Error(message);};
  const snapshotPath=SNAPSHOT_PATH;
  const hashFile=p=>{
    const hash=crypto.createHash('sha256'),fd=fs.openSync(p,'r'),b=Buffer.alloc(1024*1024);
    try {let n;while((n=fs.readSync(fd,b,0,b.length,null))){deadline();hash.update(b.subarray(0,n));}}
    finally {fs.closeSync(fd);}return hash.digest('hex');
  };
  const statePath=path.join(root,'.snapshot-state.json'),manifestPath=path.join(root,'.snapshot-manifest.jsonl'),partPath=path.join(root,'.snapshot-part');
  const regular=p=>need(!fs.lstatSync(p).isSymbolicLink() && fs.realpathSync(p)===p && fs.statSync(p).isFile(),'Snapshot internal file refused');
  function receive(items) {
  need(fs.realpathSync(root)===root,'Snapshot root changed');
  if(items?.initialize===true && Object.keys(items).length===1) {
    need(fs.readdirSync(root).length===0,'Snapshot volume not empty');
    fs.mkdirSync(path.join(root,'@dtc'),{mode:0o755});
    fs.writeFileSync(statePath,JSON.stringify({files:0,bytes:0,active:null}),{flag:'wx',mode:0o600});
    fs.writeFileSync(manifestPath,'',{flag:'wx',mode:0o600});
    if(!expectedManifest)fs.writeSync(1,'SNAPSHOT_INITIALIZED');return;
  }
  regular(statePath);regular(manifestPath);
  const state=JSON.parse(fs.readFileSync(statePath,'utf8'));
  if(items?.finalize) {
    need(Object.keys(items).length===1 && !state.active && !fs.lstatSync(partPath,{throwIfNoEntry:false}),'Snapshot incomplete');
    const manifest=fs.readFileSync(manifestPath,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));
    need((!expectedManifest || JSON.stringify(items.finalize)===JSON.stringify(expectedManifest))
      && state.files===items.finalize.files && state.bytes===items.finalize.bytes
      && manifest.length===state.files && manifest.reduce((n,f)=>n+f.size,0)===state.bytes
      && crypto.createHash('sha256').update(JSON.stringify(manifest)).digest('hex')===items.finalize.hash,'Snapshot final manifest mismatch');
    const found=[];
    function walk(dir,rel='') {
      for(const e of fs.readdirSync(dir,{withFileTypes:true})) {
        deadline();
        if(!rel && [path.basename(statePath),path.basename(manifestPath)].includes(e.name))continue;
        const full=path.join(dir,e.name),p=rel+e.name;
        need(!e.isSymbolicLink() && fs.realpathSync(full)===full,'Snapshot final link/path refused');
        if(e.isDirectory()) {
          if(p==='@dtc')need(fs.readdirSync(full).length===0,'Snapshot workspace mask not empty');
          else walk(full,p+'/');
        } else {need(e.isFile() && snapshotPath(p),'Snapshot final file refused');found.push(p);}
      }
    }
    walk(root);
    need(JSON.stringify(found.sort())===JSON.stringify(manifest.map(f=>f.p).sort()),'Snapshot final inventory mismatch');
    for(const f of manifest) need(fs.statSync(path.join(root,f.p)).size===f.size && hashFile(path.join(root,f.p))===f.hash,'Snapshot final persisted hash differs');
    if(expectedManifest) fs.writeSync(2,`R6414_TRANSFER stage=verified files=${state.files} bytes=${state.bytes} elapsed_ms=${Date.now()-start}\n`);
    fs.writeSync(1,'SNAPSHOT_FINAL_OK');return;
  }
  need(Array.isArray(items) && items.length>0 && items.length<=512,'Invalid batch');
  let bytes=0,newBytes=0,newFiles=0;const seen=new Set();
  // Validate the WHOLE batch before any write. Every destination ancestor is
  // checked again; exclusive create never overwrites an existing file/link.
  for(const f of items) {
    need(snapshotPath(f.p) && /^[a-f0-9]{64}$/.test(f.hash),'Invalid snapshot path/hash');
    const b=Buffer.isBuffer(f.data)?f.data:Buffer.from(f.data,'base64');bytes+=b.length;
    need((Buffer.isBuffer(f.data) || b.toString('base64')===f.data) && b.length===f.size && bytes<=8*1024*1024
      && crypto.createHash('sha256').update(b).digest('hex')===f.hash,'Snapshot payload mismatch');
    const dst=path.join(root,f.p);
    let dir=root;
    for(const part of f.p.split('/').slice(0,-1)) {
      dir=path.join(dir,part);
      if(fs.existsSync(dir)) need(!fs.lstatSync(dir).isSymbolicLink() && fs.realpathSync(dir)===dir && fs.statSync(dir).isDirectory(),'Snapshot ancestor refused');
    }
    need(!fs.lstatSync(dst,{throwIfNoEntry:false}),'Snapshot destination already exists');
    need(!seen.has(f.p),'Duplicate snapshot destination');seen.add(f.p);
    if(Object.hasOwn(f,'offset')) {
      need(items.length===1 && Number.isSafeInteger(f.totalSize) && f.totalSize>8*1024*1024
        && Number.isSafeInteger(f.offset) && f.offset>=0 && b.length>0 && f.offset+b.length<=f.totalSize,'Invalid snapshot fragment');
      if(f.offset===0) {
        need(!state.active && !fs.existsSync(partPath),'Snapshot fragment already active');
        newBytes+=f.totalSize;newFiles++;
      } else {
        need(state.active?.p===f.p && state.active.totalSize===f.totalSize && state.active.offset===f.offset,'Snapshot fragment offset/identity mismatch');
        regular(partPath);need(fs.statSync(partPath).size===f.offset,'Snapshot partial size differs');
      }
      need(f.offset+b.length===f.totalSize ? /^[a-f0-9]{64}$/.test(f.fileHash) : !Object.hasOwn(f,'fileHash'),'Snapshot final file hash missing/unexpected');
    } else {need(!state.active,'Snapshot incomplete fragment');newBytes+=f.size;newFiles++;}
  }
  need(state.bytes+newBytes<=320*1024*1024 && state.files+newFiles<=50000,'Snapshot global size/count cap exceeded');
  const completed=[];
  for(const f of items) {
    deadline();
    const dst=path.join(root,f.p),b=Buffer.isBuffer(f.data)?f.data:Buffer.from(f.data,'base64');
    fs.mkdirSync(path.dirname(dst),{recursive:true,mode:0o755});
    if(Object.hasOwn(f,'offset')) {
      fs.writeFileSync(partPath,b,{flag:f.offset===0?'wx':'a',mode:0o600});
      state.active={p:f.p,totalSize:f.totalSize,offset:f.offset+b.length};
      if(state.active.offset!==f.totalSize)continue;
      need(hashFile(partPath)===f.fileHash,'Snapshot complete file hash differs');
      fs.chmodSync(partPath,0o444);fs.renameSync(partPath,dst);state.active=null;
    } else {
      fs.writeFileSync(dst,b,{flag:'wx',mode:0o444});
      need(hashFile(dst)===f.hash,'Snapshot persisted hash differs');
    }
    completed.push(JSON.stringify({p:f.p,size:f.totalSize??f.size,hash:f.fileHash??f.hash}));
  }
  if(completed.length)fs.appendFileSync(manifestPath,completed.join('\n')+'\n');
  state.files+=newFiles;state.bytes+=newBytes;fs.writeFileSync(statePath,JSON.stringify(state));
  if(!expectedManifest)fs.writeSync(1,'SNAPSHOT_BATCH_OK');
  }
  function deadline(){need(!expectedManifest || Date.now()-start<60000,'Snapshot receiver deadline exceeded');}
  if(!expectedManifest) return receive(JSON.parse(fs.readFileSync(0,'utf8')));
  // Narrow binary framing, NOT a general archive extractor: JSON metadata then
  // raw bytes, regular files only. No tar links, modes, names or shell commands.
  const start=Date.now();let frames=0,headers=0,payload=0;
  function read(n) {
    need(Number.isSafeInteger(n) && n>=0 && n<=8*1024*1024,'Snapshot stream size refused');
    const b=Buffer.alloc(n);let offset=0;
    while(offset<n) {
      need(Date.now()-start<60000,'Snapshot receiver deadline exceeded');
      const count=fs.readSync(0,b,offset,n-offset,null);
      need(count>0,'Snapshot stream incomplete');offset+=count;
    }
    return b;
  }
  receive({initialize:true});
  for(;;) {
    need(++frames<=50100,'Snapshot stream frame cap exceeded');
    const size=read(4).readUInt32BE();headers+=size+4;
    need(size>0 && size<=1024*1024 && headers<=64*1024*1024,'Snapshot stream header cap exceeded');
    const frame=JSON.parse(read(size).toString('utf8'));
    if(frame.finalize) {
      need(fs.readSync(0,Buffer.alloc(1),0,1,null)===0,'Snapshot stream trailing data');
      fs.writeSync(2,`R6414_TRANSFER stage=verify files=${expectedManifest.files} bytes=${payload} elapsed_ms=${Date.now()-start}\n`);
      receive(frame);return;
    }
    need(Array.isArray(frame) && frame.length>0 && frame.length<=512,'Invalid stream batch');
    let bytes=0;
    for(const f of frame) {
      need(f && typeof f==='object' && !Array.isArray(f)
        && Object.keys(f).every(k=>['p','size','hash','offset','totalSize','fileHash'].includes(k))
        && Number.isSafeInteger(f.size) && f.size>=0,'Invalid stream metadata');
      bytes+=f.size;need(bytes<=8*1024*1024,'Snapshot stream batch cap exceeded');
    }
    payload+=bytes;need(payload<=320*1024*1024,'Snapshot stream payload cap exceeded');
    for(const f of frame)f.data=read(f.size);
    receive(frame);
  }
}
function snapshotTransfer(inventory,batches=snapshotBatches,checkpoint=()=>{},metrics) {
  const time=(name,fn)=>metrics?metrics.time(name,fn):fn();
  checkpoint();
  const dir=time('path',()=>fs.realpathSync(fs.mkdtempSync(path.join(require('node:os').tmpdir(),'r6414-transfer-'))));
  const ownedDir=fs.lstatSync(dir);
  const file=path.join(dir,'dependencies.bin');let fd,ownedFile,bytes=0,frames=0;
  const cleanup=()=>{
    if(fd!==undefined){fs.closeSync(fd);fd=undefined;}
    const currentDir=fs.lstatSync(dir,{throwIfNoEntry:false});
    if(!currentDir)return;
    need(!currentDir.isSymbolicLink() && fs.realpathSync(dir)===dir
      && currentDir.dev===ownedDir.dev && currentDir.ino===ownedDir.ino,'Snapshot transfer directory identity changed; removal refused');
    const currentFile=fs.lstatSync(file,{throwIfNoEntry:false});
    need(!currentFile || (ownedFile && currentFile.isFile() && !currentFile.isSymbolicLink()
      && currentFile.dev===ownedFile.dev && currentFile.ino===ownedFile.ino),'Snapshot transfer file identity changed; removal refused');
    if(currentFile)fs.unlinkSync(file);
    fs.rmdirSync(dir); // Nonrecursive: never delete unexpected neighbouring files.
    need(!fs.existsSync(dir),'Snapshot transfer disappearance not confirmed');
  };
  function write(b) {
    checkpoint();bytes+=b.length;
    need(bytes<=snapshotLimits.bytes+64*1024*1024,'Snapshot transfer size cap exceeded');
    for(let offset=0;offset<b.length;) {
      checkpoint();
      const written=time('write',()=>fs.writeSync(fd,b,offset,b.length-offset));
      need(written>0,'Snapshot stream write incomplete');offset+=written;
    }
  }
  function header(value) {
    const b=time('manifest',()=>Buffer.from(JSON.stringify(value))),prefix=Buffer.alloc(4);prefix.writeUInt32BE(b.length);
    need(b.length<=1024*1024,'Snapshot transfer header cap exceeded');write(prefix);write(b);
  }
  try {
    fd=time('write',()=>fs.openSync(file,'wx',0o600));
    ownedFile=fs.fstatSync(fd);
    batches(inventory,batch=>{
      checkpoint();need(++frames<=50100,'Snapshot transfer frame cap exceeded');
      header(time('manifest',()=>batch.map(({data,...metadata})=>metadata)));
      for(const f of batch)write(Buffer.isBuffer(f.data)?f.data:Buffer.from(f.data,'base64'));
    },{...snapshotLimits,binary:true,metrics,checkpoint});
    const manifest=time('manifest',()=>JSON.stringify(inventory.files));
    const expected={files:inventory.files.length,bytes:inventory.bytes,hash:time('hash',()=>sha(manifest))};
    header({finalize:expected});time('write',()=>fs.closeSync(fd));fd=undefined;
    checkpoint();
    return {file,bytes,frames,expected,cleanup};
  } catch(e) {cleanup();throw e;}
}
function snapshotManifest(inventory,metrics) {
  // Retain the full relative-path/size/SHA-256 inventory locally after the
  // disposable Linux copy is destroyed. No payload, environment or business data.
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'r6413-manifest-'));
  const file=path.join(dir,'dependencies.json');
  const time=(name,fn)=>metrics?metrics.time(name,fn):fn();
  const manifest=time('manifest',()=>JSON.stringify(inventory.files));
  time('write',()=>fs.writeFileSync(file,manifest,{flag:'wx',mode:0o600}));
  return file;
}
function verifyVolume(v,name,nonce) {
  need(v.Name===name && v.Driver==='local' && v.Scope==='local' && !Object.keys(v.Options || {}).length
    && v.Labels?.['mvdw.r649.run']===nonce && v.Labels?.['mvdw.r6412.kind']==='dependencies',
    'Disposable dependency volume identity/options mismatch; removal refused');
}
function main(args, run=spawnSync, env=process.env, log=console.log,
  snapshot={inventory:snapshotInventory,batches:snapshotBatches,manifest:snapshotManifest},cancelled=()=>false,shared) {
  const o=options(args);
  need(o.mode!=='migrate','Migration disabled: real pending-migration inventory and reviewed Linux snapshot authorization are not established');
  const metrics=snapshotMetrics(log,shared);
  const evidence=audit();
  if(o.mode==='static') { log('REUSSI: source hashes, Medusa 2.19.0 and isolated asset allowlist; no Docker/Medusa process.'); return; }
  for(const k of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']) need(!env[k],`Ambiguous Docker override: ${k}`);
  // Feasibility is decided before ANY Docker resource creation or payload read.
  const inventoryStart=Date.now();
  const linuxPreparation=['compare-dependencies','linux-preflight'].includes(o.mode);
  let dependencyInventory;
  if(linuxPreparation) {
    metrics.report('complete');metrics.stage('inventory');log('R6414_SNAPSHOT stage=inventory');
    let state='failed';
    try {dependencyInventory=metrics.time('path',()=>snapshot.inventory());state='complete';}
    finally {metrics.report(state);}
  }
  if(dependencyInventory) {
    log(`R6412_SNAPSHOT files=${dependencyInventory.files.length} bytes=${dependencyInventory.bytes} cap_bytes=${snapshotLimits.bytes} cap_files=${snapshotLimits.files}`);
    log(`R6414_SNAPSHOT stage=inventoried elapsed_ms=${Date.now()-inventoryStart} native_files=${dependencyInventory.files.filter(f=>f.p.endsWith('.node')).length} linux_compatibility=requires-runtime-check`);
  }
  if(linuxPreparation)metrics.stage('resources');
  const clean={};
  for(const k of ['PATH','Path','SystemRoot','WINDIR','USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP','ProgramData']) if(env[k]) clean[k]=env[k];
  let preparationDeadline,cleaning=false;
  const checkCancellation=()=>need(!cancelled(),'Snapshot preparation cancelled');
  function call(a,input,extra={},io={}) {
    if(!cleaning)checkCancellation();
    const timeout=preparationDeadline?Math.min(60000,preparationDeadline-Date.now()):60000;
    need(timeout>0,'Snapshot preparation total budget exceeded');
    const invoke=()=>run('docker',a,{input,env:{...clean,...extra},timeout,maxBuffer:8*1024*1024,windowsHide:true,...io});
    const r=linuxPreparation?metrics.time('docker',invoke):invoke();
    // No library stderr, Docker Config.Env or command arguments in reports.
    // Diagnose only the failed Docker operation. Never surface stdout/stderr,
    // command arguments, environment, ephemeral PostgreSQL passwords or URLs.
    const stderr=Buffer.from(r.stderr || '').toString('utf8');
    if(a.includes('exec') && a.includes('-e')) for(const line of stderr.split(/\r?\n/))
      if(/^R6414_TRANSFER stage=(verify|verified) files=\d{1,5} bytes=\d{1,9} elapsed_ms=\d{1,9}$/.test(line))log(line);
    const stages='boot|environment|network-positive|network-negative|dependencies|dependencies-profile|dependencies-utils|dependencies-sdk|dependencies-framework|dependencies-medusa-loaders|initialize-container|postgres-connect|connection-contract|schema-inventory|partial-module-load|module-contract|preflight|up|verify-up|down|verify-down|shutdown-prepare|shutdown-modules|shutdown-container|shutdown-postgres|complete';
    const isRuntime=a.includes('runtime.cjs');
    const progress=isRuntime ? [...stderr.matchAll(new RegExp(`^R6410_RUNTIME stage=(${stages}) elapsed_ms=(\\d{1,9})\\r?$`,'gm'))] : [];
    const runtimeStage=isRuntime ? stderr.match(new RegExp(`^BLOQUE: runtime stage (${stages}) failed(?:;|\\r?$)`,'m')) : null;
    // Emit ONLY the exact checkpoint grammar, including when spawnSync times
    // out. Raw library/Docker output and arguments remain private.
    for(const p of progress) log(`RUNTIME_PROGRESS stage=${p[1]} elapsed_ms=${p[2]}`);
    // Diagnostic mode emits numeric counters and five fixed resolved paths only.
    // Preserve partial measurements on timeout, never raw library output.
    const measuring=isRuntime && a.at(-1)==='measure-dependencies';
    let measured=false;
    if(measuring) {
      const metrics='elapsed_ms|cpu_ms|resolve_ms|read_ms|realpath_ms|compile_self_ms|loader_ms|guard_ms|loads|resolves|reads|realpaths|compiled|refused|cache_modules';
      for(const line of stderr.split(/\r?\n/)) {
        if(new RegExp(`^R6411_IMPORT state=(partial|complete|failed)(?: (?:${metrics})=\\d{1,9}){15}$`).test(line)
          && new Set(line.split(' ').slice(2).map(x=>x.split('=')[0])).size===15) {
          log(line);
          if(line.startsWith('R6411_IMPORT state=complete ') && / refused=0(?: |$)/.test(line)
            && / cache_modules=[1-9]\d*(?: |$)/.test(line)) measured=true;
        }
        if(/^R6411_PATH entry=(framework-utils|utils|sdk|framework|medusa-loaders) relative=/.test(line)) {
          const paths={
            'framework-utils':'@medusajs/framework/dist/utils/index.js', utils:'@medusajs/utils/dist/index.js',
            sdk:'@medusajs/modules-sdk/dist/index.js', framework:'@medusajs/framework/dist/index.js',
            'medusa-loaders':'@medusajs/medusa/dist/loaders/index.js'
          };
          if(Object.entries(paths).some(([entry,relative])=>line===`R6411_PATH entry=${entry} relative=${relative}`)) log(line);
        }
      }
    }
    const code=isRuntime ? stderr.match(/^BLOQUE: runtime stage [a-z-]+ failed; code=(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EACCES|EROFS|ENOENT|MODULE_NOT_FOUND|ERR_DLOPEN_FAILED|3D000|28P01|28000|42501|unspecified); no automatic retry\.\r?$/m) : null;
    const step=a.includes('runtime.cjs') ? 'medusa-runtime'
      : a.includes('/proc/self/mountinfo') ? 'live-tmpfs-check'
      : a.includes('exec') ? 'container-exec'
      : a.includes('create') ? 'container-create'
      : a.includes('start') ? 'container-start'
      : a.includes('rm') ? 'container-removal' : 'docker-inspection';
    const allowedCodes=new Set(['ETIMEDOUT','EACCES','ENOENT','EPIPE']);
    const failure=r.error?.code==='ETIMEDOUT' ? 'timeout-60s'
      : r.error ? `spawn-${allowedCodes.has(r.error.code) ? r.error.code : 'error'}`
      : Number.isInteger(r.status) ? `exit-${r.status}`
      : r.signal ? 'terminated-by-signal' : 'unknown';
    const classification=/OCI runtime exec failed|unable to start container process/i.test(stderr) ? 'oci-exec'
      : /container .* is not running|container .* not running/i.test(stderr) ? 'container-not-running'
      : /permission denied|access is denied/i.test(stderr) ? 'access-denied'
      : /executable file not found|no such file or directory/i.test(stderr) ? 'missing-executable'
      : runtimeStage || progress.length ? 'isolated-runtime-stage' : 'unspecified';
    const last=progress.at(-1);
    need(!r.error && r.status===0,`Docker ${a.includes('exec')?'runtime/check':a[0]} failed/blocked/timed out (step=${step}, failure=${failure}, class=${classification}${runtimeStage?`, stage=${runtimeStage[1]}`:''}${code?`, code=${code[1]}`:''}${last?`, last=${last[1]}, elapsed-ms=${last[2]}`:''}); no automatic retry`);
    need(!measuring || measured,'Dependency measurement incomplete; no automatic retry');
    return Buffer.from(r.stdout || '').toString('utf8').trim();
  }
  const d=(a,input,extra,io)=>call(['--context',o.context,...a],input,extra,io);
  const inspect=id=>JSON.parse(d(['inspect','--format','{{json .}}',id]));
  function engine() {
    need(call(['context','inspect',o.context,'--format','{{.Endpoints.docker.Host}}'])===o.endpoint,'Docker endpoint mismatch');
    need(d(['info','--format','{{.ID}}'])===o.engine && d(['info','--format','{{.OSType}}'])==='linux','Docker Engine identity/OS mismatch');
  }
  if(o.mode==='identify') {
    const endpoint=call(['context','inspect',o.context,'--format','{{.Endpoints.docker.Host}}']);
    need(['npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine'].includes(endpoint),'Remote endpoint refused');
    log(JSON.stringify({context:o.context,endpoint,engine:d(['info','--format','{{.ID}}']),os:d(['info','--format','{{.OSType}}'])},null,2));
    return;
  }
  engine();
  const image=ref=>JSON.parse(d(['image','inspect','--format','{{json .}}',ref]));
  const pgImage=image('postgres:15-alpine'), nodeImage=image(o['node-image']);
  for(const im of [pgImage,nodeImage]) need(/^sha256:[a-f0-9]{64}$/.test(im.Id) && im.Os==='linux','Local Linux image identity missing');
  need(JSON.stringify(Object.keys(pgImage.Config.Volumes || {}))==='["/var/lib/postgresql/data"]','Unexpected PostgreSQL image storage');
  need((pgImage.Config.Env || []).includes('PGDATA=/var/lib/postgresql/data')
    && (pgImage.Config.Env || []).every(s=>/^(PATH|LANG|GOSU_VERSION|PG_MAJOR|PG_VERSION|PG_SHA256|PGDATA|DOCKER_PG_LLVM_DEPS)=/.test(s)), 'Unexpected PostgreSQL image environment/data directory');
  need(Object.keys(nodeImage.Config.Volumes || {}).length===0
    && (nodeImage.Config.Env || []).every(s=>/^(PATH|NODE_VERSION|YARN_VERSION)=/.test(s)),'Node image contains unexpected environment/volumes');
  const contract={context:o.context,endpoint:o.endpoint,engine:o.engine,postgresImage:pgImage.Id,nodeImage:nodeImage.Id,
    evidence,method:'network-none/shared-loopback/raw-config/one-module/up-down/v1'};
  const approval=sha(JSON.stringify(contract));
  if(o.mode==='migrate') need(o.approved===approval,'Reviewed preflight/source/image/Engine hash differs');
  log(JSON.stringify({phase:o.mode,context:o.context,endpoint:o.endpoint,engine:o.engine,
    postgresImage:pgImage.Id,nodeImage:nodeImage.Id,auditedInstalledSources:Object.keys(require('./migration-source-lock.json')).length}));
  const nonce=crypto.randomBytes(16).toString('hex');
  const password=crypto.randomBytes(32).toString('hex');
  const db=`r649_${nonce}`;
  const specs=[];
  let volume;
  const inspectVolume=()=>{if(volume) verifyVolume(JSON.parse(d(['volume','inspect',volume,'--format','{{json .}}'])),volume,nonce);};
  const inspectOwned=(s,running=false)=>{
    // Keep all safety checks; only surface the precise failed condition.
    // Error descriptions are fixed strings, never container environment or secrets.
    try {
      const c=inspect(s.id);
      inspectVolume();
      // No mutation: read /proc/self/mountinfo from the verified disposable
      // container only, before any database or Medusa operations.
      const live=running ? d(['exec',s.id,'/bin/cat','/proc/self/mountinfo']) : undefined;
      verifyContainer(c,s,running,live);
    }
    catch(e) {
      const safeReasons=new Set([
        'Disposable container identity mismatch',
        'Disposable container is not running after start',
        'Unexpected network, ports, device or privileges',
        'Unexpected mount/storage',
        'Missing/duplicate or persistent mount',
        'Live mountinfo unavailable; tmpfs cannot be verified',
        'Live tmpfs missing/incorrect: /var/lib/postgresql/data',
        'Live tmpfs missing/incorrect: /docker-entrypoint-initdb.d',
        'Live tmpfs missing/incorrect: /tmp',
        'Live tmpfs missing/incorrect: /lab/node_modules/@dtc',
        'Runtime security/workspace mask settings differ'
      ]);
      const reason=safeReasons.has(e?.message) ? e.message : 'Unexpected verification error';
      throw Error(`Identity/storage check failed (${s.role}, ${running?'running':'initial/cleanup'}): ${reason}; removal refused. Inspect only ${s.name}, ID ${s.id}, label mvdw.r649.run=${nonce}${volume?`, dependency volume ${volume}`:''}`);
    }
  };
  // Only numeric non-loopback targets are used. Read-only network metadata;
  // no service query and no business credentials. Network none prevents packets.
  const denied=new Set(['1.1.1.1','169.254.169.254']);
  const businessIds=d(['ps','--quiet','--no-trunc']).split(/\s+/).filter(Boolean);
  for(const id of businessIds) {
    const networks=JSON.parse(d(['inspect','--format','{{json .NetworkSettings.Networks}}',id]));
    for(const n of Object.values(networks || {})) for(const ip of [n.IPAddress,n.Gateway]) if(ip && !ip.startsWith('127.')) denied.add(ip);
  }
  let completed=false;
  let uncertainCreation=false;
  try {
    function create(s,a,extra) {
      engine();
      // Exclusive create, no start/exec/removal by a pre-existing name.
      try { s.id=d(['create','--pull=never','--name',s.name,'--label',`mvdw.r649.run=${nonce}`,...a],undefined,extra); }
      catch { uncertainCreation=true; throw Error(`Creation unconfirmed; inspect only ${s.name}, label mvdw.r649.run=${nonce}; never delete on name alone`); }
      if(!/^[a-f0-9]{64}$/.test(s.id)) {uncertainCreation=true;throw Error(`Creation identity unconfirmed: ${s.name}; label mvdw.r649.run=${nonce}; manual inspection required`);}
      specs.push(s); inspectOwned(s);
      d(['start',s.id]); inspectOwned(s,true); return s;
    }
    const pg=create({name:`r649-pg-${nonce}`,nonce,image:pgImage.Id,network:'none',role:'pg',mounts:[
      {type:'tmpfs',dst:'/var/lib/postgresql/data'},{type:'tmpfs',dst:'/docker-entrypoint-initdb.d'}]},
      ['--network=none','--tmpfs','/var/lib/postgresql/data','--tmpfs','/docker-entrypoint-initdb.d',
        '--env','POSTGRES_USER=r649_test','--env',`POSTGRES_DB=${db}`,'--env','POSTGRES_PASSWORD',
        '--entrypoint','/usr/local/bin/docker-entrypoint.sh',pgImage.Id,'postgres','-c','listen_addresses=127.0.0.1','-c','port=5432'],{POSTGRES_PASSWORD:password});
    let ready=false;
    for(let i=0;i<30;i++) {
      // This is initialization readiness only, never a retry of a migration.
      const r=run('docker',['--context',o.context,'exec',pg.id,'pg_isready','-U','r649_test','-d',db],{env:clean,timeout:5000,windowsHide:true});
      if(!r.error && r.status===0) {ready=true;break;}
      if(r.error) throw Error('PostgreSQL readiness access blocked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,500);
    }
    need(ready,'Disposable PostgreSQL not ready');
    function createApp(suffix,linux=false) {return create({name:`r649-${suffix}-${nonce}`,nonce,image:nodeImage.Id,network:`container:${pg.id}`,role:'app',mounts:[
      {type:'tmpfs',dst:'/tmp'},{type:'tmpfs',dst:'/lab/node_modules/@dtc',ro:true},
      linux?{type:'volume',dst:'/lab/node_modules',name:volume,ro:true}:{type:'bind',dst:'/lab/node_modules',src:deps},
      {type:'bind',dst:'/lab/app',src:lab}]},
      ['--network',`container:${pg.id}`,'--read-only','--tmpfs','/tmp','--tmpfs','/lab/node_modules/@dtc:ro',
        '--user','1000:1000','--cap-drop','ALL','--security-opt','no-new-privileges',
        '--mount',`type=${linux?'volume':'bind'},source=${linux?volume:deps},target=/lab/node_modules,readonly${linux?',volume-nocopy':''}`,
        '--mount',`type=bind,source=${lab},target=/lab/app,readonly`,
        '--workdir','/lab/app','--entrypoint','/usr/bin/env',nodeImage.Id,'-i','PATH=/usr/local/bin:/usr/bin:/bin',
        'node','-e','setInterval(()=>{},1000)']);}
    let app=o.mode==='linux-preflight'?undefined:createApp('app');
    log(JSON.stringify({postgres:{id:pg.id,name:pg.name,network:'none',storage:'data+empty-init-directory/tmpfs'},
      ...(app?{runtime:{id:app.id,name:app.name,network:app.network,mounts:'lab+node_modules/read-only; @dtc masked by empty read-only tmpfs; tmp/tmpfs'}}:{}),
      ownershipLabel:'mvdw.r649.run',nonce,database:db,publishedPorts:[]}));
    function runtime(mode) {
      engine(); specs.forEach(s=>inspectOwned(s,true));
      need(sha(JSON.stringify({...contract,evidence:audit()}))===approval,'Sources changed during experiment');
      const readonly=!['up','down'].includes(mode);
      const url=`postgresql://r649_test:${password}@127.0.0.1:5432/${db}?options=${encodeURIComponent(`-c default_transaction_read_only=${readonly?'on':'off'}`)}`;
      const output=d(['exec',app.id,'/usr/bin/env','-i','PATH=/usr/local/bin:/usr/bin:/bin','HOME=/tmp',
        'NODE_ENV=production','MEDUSA_DISABLE_TELEMETRY=true','MEDUSA_WORKER_MODE=server','DB_MIGRATION_CONCURRENCY=1',
        `DATABASE_URL=${url}`,`R649_NONCE=${nonce}`,`R649_DENY_IPS=${JSON.stringify([...denied].sort())}`,'node','runtime.cjs',mode]);
      // The runtime only emits whitelisted diagnostics; redact ephemeral password defensively.
      if(mode!=='measure-dependencies') log(output.replaceAll(password,'[disposable-password]'));
    }
    function removeOwned(s) {
      engine();inspectOwned(s);
      d(['rm','--force','--volumes',s.id]);
      need(!d(['ps','--all','--quiet','--no-trunc','--filter',`id=${s.id}`]),'Container disappearance not confirmed');
      need(!d(['ps','--all','--quiet','--no-trunc','--filter',`name=^/${s.name}$`]),'Container name still present');
      specs.splice(specs.indexOf(s),1);
    }
    if(linuxPreparation) {
      // One binary stream of existing bounded batches. No process/inspection
      // per batch: identical identity checks bracket the single Docker exec.
      // Keep 60s per call, 10 minutes total, including local stream preparation.
      const inventory=dependencyInventory;
      const volumeName=`r6412-deps-${nonce}`;
      engine();
      need(!d(['volume','ls','--quiet','--filter',`name=^${volumeName}$`]),'Pre-existing dependency volume refused');
      // Docker may return an existing volume on create; trust neither name nor
      // successful exit. A fresh random ownership label must match as well.
      try {
        need(d(['volume','create','--driver','local','--label',`mvdw.r649.run=${nonce}`,
          '--label','mvdw.r6412.kind=dependencies',volumeName])===volumeName,'Volume creation unconfirmed');
      } catch {throw Error(`Volume creation unconfirmed; inspect only ${volumeName}, label mvdw.r649.run=${nonce}; never delete on name alone`);}
      volume=volumeName;inspectVolume();
      const prep=create({name:`r6412-prepare-${nonce}`,nonce,image:nodeImage.Id,network:'none',role:'prepare',
        mounts:[{type:'volume',dst:'/snapshot',name:volume,ro:false}]},
        ['--network=none','--read-only','--user','0:0','--cap-drop','ALL','--security-opt','no-new-privileges',
          '--mount',`type=volume,source=${volume},target=/snapshot,volume-nocopy`,
          '--entrypoint','/usr/bin/env',nodeImage.Id,'-i','PATH=/usr/local/bin:/usr/bin:/bin','node','-e','setInterval(()=>{},1000)']);
      const prepStart=Date.now();
      preparationDeadline=prepStart+600000;
      metrics.report('complete');metrics.stage('prepare-stream');
      log('R6416_BUDGET stage=start limit_ms=600000 inventory_included=false resources_included=false');
      let transfer,input;
      let preparationState='failed';
      try {
        log('R6414_SNAPSHOT stage=prepare-stream');
        transfer=snapshotTransfer(inventory,snapshot.batches,()=>{
          checkCancellation();need(Date.now()<preparationDeadline,'Snapshot preparation total budget exceeded');
        },metrics);
        for(const [p,h] of Object.entries(require('./migration-source-lock.json')))
          need(inventory.files.some(f=>f.p===p && f.hash===h),'Snapshot audited source missing/different');
        log(`R6414_SNAPSHOT stage=prepared elapsed_ms=${Date.now()-prepStart} frames=${transfer.frames} stream_bytes=${transfer.bytes}`);
        metrics.report('complete');metrics.stage('transfer-and-verify');
        engine();inspectOwned(prep,true);
        const receiver=`(${snapshotReceiver.toString().replace('SNAPSHOT_PATH',snapshotPath.toString())})('/snapshot',${JSON.stringify(transfer.expected)})`;
        need(!fs.lstatSync(transfer.file).isSymbolicLink() && fs.realpathSync(transfer.file)===transfer.file,'Snapshot stream link refused');
        input=fs.openSync(transfer.file,'r');
        need(fs.fstatSync(input).isFile() && fs.fstatSync(input).size===transfer.bytes,'Snapshot stream size changed');
        const transferStart=Date.now();log('R6414_SNAPSHOT stage=transfer-and-verify docker_execs=1');
        need(d(['exec','-i',prep.id,'/usr/bin/env','-i','PATH=/usr/local/bin:/usr/bin:/bin','node','-e',receiver],
          undefined,undefined,{stdio:[input,'pipe','pipe']})==='SNAPSHOT_FINAL_OK','Snapshot final verification missing');
        log(`R6414_SNAPSHOT stage=transferred-and-verified elapsed_ms=${Date.now()-transferStart}`);
        engine();inspectOwned(prep,true);
        need(Date.now()<preparationDeadline,'Snapshot preparation total budget exceeded');
        preparationState='complete';
      } finally {
        const budgetElapsed=Date.now()-prepStart;
        preparationDeadline=undefined;
        metrics.report(preparationState);
        log(`R6416_BUDGET stage=end state=${preparationState} elapsed_ms=${budgetElapsed} limit_ms=600000`);
        metrics.stage('stream-cleanup');
        let cleanupState='failed';
        try {
          try {if(input!==undefined)fs.closeSync(input);}
          finally {if(transfer)transfer.cleanup();}
          cleanupState='complete';
        } finally {
          metrics.report(cleanupState);
        }
      }
      metrics.stage('manifest');
      log(JSON.stringify({snapshotManifest:snapshot.manifest(inventory,metrics),manifest_sha256:sha(JSON.stringify(inventory.files))}));
      metrics.report('complete');
      log(`R6412_SNAPSHOT prepared_ms=${Date.now()-prepStart} manifest_sha256=${sha(JSON.stringify(inventory.files))}`);
      metrics.stage('resources');
      removeOwned(prep); // No writer remains when the Linux runtime starts.
      if(o.mode==='compare-dependencies') {
      metrics.stage('runtime');
      log('R6412_COMPARE storage=windows-bind phase=measure-dependencies');
      try {runtime('measure-dependencies');}
      catch(e) {
        // A known continuing synchronous import can hit the external bound.
        // All identity, environment, measurement or other failures still stop.
        need(/step=medusa-runtime, failure=timeout-60s, class=isolated-runtime-stage/.test(e.message)
          && /last=dependencies-profile/.test(e.message),'Baseline failed beyond the known import timeout');
        log('R6412_COMPARE storage=windows-bind result=timeout-60s');
      }
      removeOwned(app);
      }
      metrics.report('complete');
      log('R6414_SNAPSHOT stage=source-recheck');
      metrics.stage('source-recheck');
      const after=metrics.time('path',()=>snapshot.inventory());
      need(JSON.stringify(after.files)===JSON.stringify(inventory.files.map(({p,size})=>({p,size}))), 'Snapshot source inventory changed');
      for(const f of inventory.files) {
        checkCancellation();
        const b=metrics.time('read',()=>fs.readFileSync(path.join(after.root,f.p)));
        need(metrics.time('hash',()=>sha(b))===f.hash,'Snapshot source identity changed');metrics.copied(b.length);
      }
      metrics.report('complete');metrics.stage('runtime');
      app=createApp('linux',true);
      if(o.mode==='compare-dependencies') {
        log('R6412_COMPARE storage=linux-volume phase=measure-dependencies');
        runtime('measure-dependencies');
      }
      log('R6412_COMPARE storage=linux-volume phase=preflight');
      runtime('preflight');
      if(o.mode==='linux-preflight') log('STOP B: review this Linux preflight; migration remains disabled and no authorization hash is issued.');
      completed=true;
      // This new storage path is a read-only prototype, never migration approval.
      return;
    }
    runtime(o.mode==='measure-dependencies' ? 'measure-dependencies' : 'preflight');
    if(o.mode==='measure-dependencies') log('REUSSI: targeted utils import measured; no Medusa initialization, SQL, migration or approval hash.');
    if(o.mode==='migrate') {
      runtime('up'); runtime('verify-up'); runtime('down'); runtime('verify-down');
      log('REUSSI: real installed Medusa migration, marker/history verification and scoped rollback.');
    }
    completed=true;
  } finally {
    cleaning=true;
    if(linuxPreparation) {metrics.report('leaving');metrics.stage('cleanup');}
    // Reversed order: runtime, then its network namespace owner / PostgreSQL tmpfs.
    // Refuse ALL deletion if any identity/storage check fails.
    engine(); specs.forEach(s=>inspectOwned(s));
    for(const s of [...specs].reverse()) {
      engine(); inspectOwned(s);
      // Remove anonymous volumes attached to THIS verified container only; never prune global volumes.
      d(['rm','--force','--volumes',s.id]);
      need(!d(['ps','--all','--quiet','--no-trunc','--filter',`id=${s.id}`]),'Container disappearance not confirmed');
      need(!d(['ps','--all','--quiet','--no-trunc','--filter',`name=^/${s.name}$`]),'Container name still present');
    }
    if(volume) {
      engine();inspectVolume();
      need(!d(['ps','--all','--quiet','--filter',`volume=${volume}`]),'Dependency volume still attached; removal refused');
      d(['volume','rm',volume]);
      need(!d(['volume','ls','--quiet','--filter',`name=^${volume}$`]),'Dependency volume disappearance not confirmed');
      log('REUSSI: owned dependency volume absent.');
    }
    if(!uncertainCreation) log('REUSSI: owned containers absent; PostgreSQL/tmp tmpfs and disposable writable layers destroyed; no retained volume/network.');
    if(linuxPreparation)metrics.report('complete');
  }
  if(completed && o.mode==='preflight') {
    log(`PREFLIGHT_REVIEW_SHA256=${approval}`);
    log('STOP B: submit this output to ChatGPT/user review. No migration executed or authorized. C requires separate specific authorization and the reviewed hash; it creates NEW resources.');
  }
}
module.exports={main,options,audit,verifyContainer,sameBindSource,snapshotPath,snapshotInventory,snapshotBatches,snapshotReceiver,snapshotTransfer,snapshotManifest,verifyVolume,snapshotMetrics};
if(require.main===module) {
  const {isMainThread,Worker,workerData}=require('node:worker_threads');
  if(isMainThread && ['compare-dependencies','linux-preflight'].includes(process.argv[2])) {
    // Keep the console responsive to Ctrl+C while synchronous Docker/FS calls
    // run. The worker observes cancellation between operations (Docker <=60s;
    // a single synchronous filesystem call cannot be preempted), then
    // uses the SAME identity-verified finally cleanup; never terminate it early.
    const flag=new Int32Array(new SharedArrayBuffer(4));
    const telemetry=new Int32Array(new SharedArrayBuffer(4*4)),started=Date.now();
    const cancel=()=>{Atomics.store(flag,0,1);console.error('R6414_SNAPSHOT stage=cancelling waiting_for_owned_cleanup=true');};
    process.on('SIGINT',cancel);process.on('SIGTERM',cancel);
    const worker=new Worker(__filename,{workerData:{args:process.argv.slice(2),flag:flag.buffer,telemetry:telemetry.buffer}});
    const heartbeat=setInterval(()=>{
      console.log(`R6416_HEARTBEAT stage=${snapshotPhases[Atomics.load(telemetry,0)]} operation=${snapshotOperations[Atomics.load(telemetry,1)]} files=${Atomics.load(telemetry,2)} bytes=${Atomics.load(telemetry,3)} total_elapsed_ms=${Date.now()-started} cancelling=${Atomics.load(flag,0)!==0}`);
    },10000);
    worker.on('error',()=>{console.error('BLOQUE: comparison worker failed; owned cleanup unconfirmed');process.exitCode=1;});
    worker.on('exit',code=>{
      clearInterval(heartbeat);
      process.removeListener('SIGINT',cancel);process.removeListener('SIGTERM',cancel);
      if(code || Atomics.load(flag,0))process.exitCode=code || 130;
    });
  } else try {
    const flag=workerData?.flag && new Int32Array(workerData.flag);
    // console.log in a worker can remain queued throughout synchronous FS work.
    // Write checkpoints directly; the supervisor heartbeat stays independent.
    const log=workerData?s=>fs.writeSync(1,s+'\n'):console.log;
    main(workerData?.args || process.argv.slice(2),spawnSync,process.env,log,undefined,()=>flag && Atomics.load(flag,0)!==0,
      workerData?.telemetry && new Int32Array(workerData.telemetry));
  } catch(e) {console.error(`BLOQUE: ${e.message}`);process.exitCode=1;}
}
