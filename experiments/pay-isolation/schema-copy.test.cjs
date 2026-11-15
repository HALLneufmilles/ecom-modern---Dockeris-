'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {main,options,allowedToc,tocObjects,stableSql,disposableChecks,catalogDiff}=require('./schema-copy.cjs');
const source='a'.repeat(64), target='b'.repeat(64), imageId='sha256:'+'c'.repeat(64);
const inventory={database:'medusa',user:'medusa',server_version_num:150010,extensions:['plpgsql'],
  relations:['cart','order','payment_collection','payment_session'].map(name=>({schema:'public',name,kind:'r'})),types:[]};
const args=mode=>[mode,'--context','desktop-linux','--engine','engine-id','--source',source,'--project','fixture','--confirm-source',`${source}/medusa`];
function fixture(patch={}) {
  const calls=[]; let label, name;
  const run=(command,a,opt)=>{
    calls.push({command,a,opt});
    const ok=s=>({status:0,stdout:Buffer.from(s || '')});
    if(a[0]==='context') return ok(patch.remote ? 'ssh://remote' : 'npipe:////./pipe/docker_engine');
    const b=a.slice(2);
    if(b[0]==='info') return ok(b.at(-1)==='{{.ID}}'?'engine-id':'linux');
    if(b[0]==='image') return patch.missingImage?{status:1}:ok(JSON.stringify({Id:imageId,Os:'linux',Config:{Volumes:patch.extraVolume?{'/other':{}}:{'/var/lib/postgresql/data':{}}}}));
    if(b[0]==='inspect') {
      if(b.at(-1)===source) return ok(JSON.stringify({Id:source,Name:'/ecom-modern-postgres',Image:imageId,State:{Running:true},HostConfig:{},Config:{Labels:{'com.docker.compose.project':patch.project || 'fixture','com.docker.compose.service':'postgres'}}}));
      const s={Id:target,Name:`/${name}`,Image:imageId,State:{Running:true},HostConfig:{NetworkMode:'none',Privileged:false,PortBindings:{},Tmpfs:{'/var/lib/postgresql/data':''}},Config:{Image:imageId,Labels:{'mvdw.schema.test':patch.badOwnership?'wrong':label}},Mounts:[{Type:'tmpfs',Destination:'/var/lib/postgresql/data'}]};
      if (patch.targetInspect) patch.targetInspect(s);
      return ok(JSON.stringify(s));
    }
    if(b[0]==='create') { name=b[b.indexOf('--name')+1]; label=b[b.indexOf('--label')+1].split('=')[1]; return ok(patch.invalidCreatedId?'not-a-full-id':target); }
    if(['start','rm','ps'].includes(b[0])) return ok();
    if(b[0]==='exec') {
      if(b.includes('/proc/self/mountinfo')) return patch.mountFailure ? {status:1} : ok(patch.mountinfo ?? '42 1 0:42 / /var/lib/postgresql/data rw,nosuid - tmpfs tmpfs rw');
      if(b.includes('pg_isready')) return ok();
      if(b.includes('pg_dump')) return ok(b.includes('--version')?'pg_dump (PostgreSQL) 15.10':b.includes(target)?'PGDMP-restored-fixture':'PGDMP-fixture');
      if(b.includes('pg_restore')) {
        if(b.includes('--version')) return ok('pg_restore (PostgreSQL) 15.10');
        const restored=opt.input?.toString()==='PGDMP-restored-fixture';
        if(b.includes('--list')) return ok(restored?(patch.restoredToc || '9; 9 9 TABLE public cart mvdw_schema_test'):patch.risky?'1; 1 1 FUNCTION public unsafe owner':'1; 1 1 TABLE public cart owner');
        if(b.includes('--file=-')) return ok(restored?(patch.restoredSql || 'CREATE TABLE public.cart(id text);'):b.includes(target)&&patch.renderedSql?patch.renderedSql:'CREATE TABLE public.cart(id text);');
        return patch.restoreFailure?{status:1}:ok();
      }
      if(b.includes('psql')) {
        const sql=b.at(-1);
        if(sql.includes("'text_equality'")) return patch.evidenceFailure?{status:1}:ok(JSON.stringify({fixture:'index metadata only'}));
        if(sql.includes('json_build_object')) return ok(JSON.stringify({...inventory,...(b.includes('mvdw_schema_test')?{database:'disposable',user:'mvdw_schema_test',...(patch.targetInventory || {})}:{}),...(patch.inventory || {})}));
        if(sql.includes('server_version_num')) return ok('150010');
        if(sql==='SELECT current_database()') return ok(b[b.indexOf('-d')+1]);
        if(sql.startsWith('CREATE DATABASE')) return ok();
      }
    }
    throw new Error('Unexpected mock operation');
  };
  return {run,calls};
}
function withExport(fn,patch={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'r648-'));
  try {
    const f=fixture(patch); main(args('export'),f.run,{},dir);
    const artifact=fs.readdirSync(dir)[0];
    const m=JSON.parse(fs.readFileSync(path.join(dir,artifact,'manifest.json')));
    const restore=['restore','--context','desktop-linux','--engine','engine-id','--artifact',artifact,'--approved-archive',m.archiveSha,'--approved-sql',m.sqlSha,'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY'];
    fn({f,dir,artifact,restore});
  } finally { fs.rmSync(dir,{recursive:true,force:true}); } // This test invocation's temp dir only.
}
test('missing/ambiguous explicit selections fail before Docker',()=>{
  for(const a of [[],['export','--context','desktop-linux'],args('export').slice(0,-2),['restore','--context','desktop-linux','--engine','engine-id']]) assert.throws(()=>options(a));
  let calls=0;
  assert.throws(()=>main(args('preflight'),()=>{calls++;},{DOCKER_HOST:'tcp://remote'}),/Ambiguous/);
  assert.equal(calls,0);
});

test('catalog diagnostic identifies fields and totals without disclosing SQL, defaults or enum labels',()=>{
  const a={relations:[{schema:'public',name:'example',kind:'r',columns:[{name:'id',not_null:false,default:"'SECRET_DEFAULT'"}],indexes:['SECRET_SQL']}],types:[{name:'status',enum_labels:['SECRET_ENUM']}],extensions:['plpgsql']};
  const b=JSON.parse(JSON.stringify(a));
  b.relations[0].columns[0].not_null=true;
  b.relations[0].columns[0].default=null;
  b.relations[0].indexes[0]='CHANGED_SQL';
  b.types[0].enum_labels.push('OTHER_SECRET');
  const report=catalogDiff(a,b), output=JSON.stringify(report);
  assert.equal(output,JSON.stringify(catalogDiff(a,b)));
  assert.equal(report.categories.relations.differenceCount,3);
  assert.equal(report.categories.types.differenceCount,1);
  assert.equal(report.categories.extensions.differenceCount,0);
  assert.equal(report.categories.relations.expectedCount,1);
  assert.ok(report.categories.relations.differences.some(d=>d.field==='relations.0.columns.0.not_null' && d.expected===false && d.actual===true));
  assert.ok(report.categories.relations.differences.every(d=>d.object.expected.name==='example'));
  assert.doesNotMatch(output,/SECRET|CHANGED_SQL/);
  assert.deepEqual(catalogDiff(a,a).categories.relations.differences,[]);
});

test('catalog diagnostic preserves object, array and serialization order differences',()=>{
  const a={relations:[{schema:'public',name:'a'},{schema:'public',name:'b'}],types:[],extensions:[]};
  const b={...a,relations:[...a.relations].reverse()};
  assert.ok(catalogDiff(a,b).categories.relations.differenceCount>0);
  assert.equal(catalogDiff({...a,types:[{name:'x',kind:'e'}]},{...a,types:[{kind:'e',name:'x'}]}).categories.types.differences[0].reason,'serialization-order');
  assert.equal(catalogDiff(a,{...a,relations:[]}).categories.relations.differenceCount,2);
});

test('catalog refusal emits diagnostic before cleanup and never reaches redump',()=>withExport(({dir,restore})=>{
  const f=fixture({targetInventory:{types:[{schema:'public',name:'extra',kind:'e'}]}});
  const original=console.error; const reports=[];
  console.error=message=>reports.push({report:JSON.parse(message),removed:f.calls.some(x=>x.a.includes('rm'))});
  try { assert.throws(()=>main(restore,f.run,{},dir),/Catalog structures differ/); }
  finally { console.error=original; }
  assert.equal(reports.length,1);
  assert.equal(reports[0].removed,false);
  assert.equal(reports[0].report.categories.types.differenceCount,1);
  assert.ok(f.calls.some(x=>x.a.includes('rm')));
  assert.ok(f.calls.at(-1).a.includes('ps'));
  assert.equal(f.calls.some(x=>x.a.includes('pg_dump')),false);
}));
test('remote endpoint and wrong engine refuse before source access',()=>{
  const f=fixture({remote:true}); assert.throws(()=>main(args('preflight'),f.run,{}),/endpoint/); assert.equal(f.calls.length,1);
  const g=fixture(); const a=args('preflight'); a[a.indexOf('engine-id')]='wrong';
  assert.throws(()=>main(a,g.run,{}),/identity mismatch/); assert.ok(!g.calls.some(x=>x.a.includes('exec')));
});
test('wrong Compose identity, missing local image and newer source stop export',()=>{
  for(const patch of [{project:'wrong'},{missingImage:true},{inventory:{server_version_num:160001}}]) {
    const f=fixture(patch); assert.throws(()=>main(args('preflight'),f.run,{}));
    assert.ok(!f.calls.some(x=>x.a.includes('--schema-only')));
  }
});
test('export is schema-only over socket, read-only, clean environment; never creates target',()=>withExport(({f})=>{
  const dump=f.calls.find(x=>x.a.includes('pg_dump') && x.a.includes('--schema-only'));
  assert.ok(dump); assert.ok(dump.a.includes('--format=custom')); assert.ok(dump.a.includes('/var/run/postgresql'));
  for(const c of f.calls.filter(x=>x.a.includes('exec'))) {
    assert.ok(c.a.some(x=>x.startsWith('PGOPTIONS=-c default_transaction_read_only=on')));
    assert.ok(c.a.includes('-i')); assert.equal(c.opt.env.DATABASE_URL,undefined);
  }
  assert.ok(!f.calls.some(x=>['create','rm','start'].some(v=>x.a.includes(v))));
}));
test('TOC allowlist refuses executable/data/external/unknown objects',()=>{
  allowedToc('1; 1 1 TABLE public cart owner\n2; 1 2 FK CONSTRAINT public link owner');
  for(const kind of ['FUNCTION','TRIGGER','EVENT TRIGGER','EXTENSION','FOREIGN TABLE','VIEW','TABLE DATA','SEQUENCE SET','POLICY','PUBLICATION','UNKNOWN']) assert.throws(()=>allowedToc(`1; 1 1 ${kind} public item owner`));
});
test('only random psql restriction tokens are normalized in rendered SQL',()=>{
  assert.equal(stableSql(Buffer.from('\\restrict abc123\nSELECT 1;\n\\unrestrict abc123')),stableSql(Buffer.from('\\restrict def456\nSELECT 1;\n\\unrestrict def456')));
  assert.notEqual(stableSql(Buffer.from('SELECT 1;')),stableSql(Buffer.from('SELECT 2;')));
});

test('TOC comparison preserves object kinds/names/multiplicity; ignores OIDs, owners and ordering',()=>{
  assert.deepEqual(tocObjects('; header\n1; 1 2 TABLE public cart medusa\n2; 1 3 SEQUENCE public cart_seq medusa'),
    tocObjects('8; 2 9 SEQUENCE public cart_seq test\n9; 2 8 TABLE public cart test'));
  assert.notDeepEqual(tocObjects('1; 1 2 TABLE public cart medusa'),tocObjects('1; 1 2 TABLE public other medusa'));
  assert.equal(tocObjects('1; 1 2 TABLE public cart medusa\n2; 1 3 TABLE public cart medusa').length,2);
});
test('review hash mismatch blocks target creation',()=>withExport(({dir,artifact,restore})=>{
  fs.appendFileSync(path.join(dir,artifact,'review.sql'),' altered');
  const f=fixture(); assert.throws(()=>main(restore,f.run,{},dir),/hashes mismatch/);
  assert.ok(!f.calls.some(x=>x.a.includes('create')));
}));
test('unexpected image volume blocks creation before any persistent storage is allocated',()=>withExport(({dir,restore})=>{
  const f=fixture({extraVolume:true}); assert.throws(()=>main(restore,f.run,{},dir),/image volumes/);
  assert.ok(!f.calls.some(x=>x.a.includes('create')));
}));
test('reviewed restoration uses new image-pinned networkless tmpfs target and verifies cleanup',()=>withExport(({dir,restore})=>{
  const f=fixture(); main(restore,f.run,{},dir);
  const create=f.calls.find(x=>x.a.includes('create')); assert.ok(create.a.includes('--pull=never')); assert.ok(create.a.includes('--network=none')); assert.ok(create.a.includes('--tmpfs'));
  assert.equal(create.a.at(-1),imageId); assert.ok(!create.a.includes('--publish'));
  const restoreCall=f.calls.find(x=>x.a.includes('--single-transaction')); assert.ok(restoreCall.a.includes(target)); assert.ok(!restoreCall.a.includes(source));
  const redump=f.calls.find(x=>x.a.includes('pg_dump') && x.a.includes('--schema-only'));
  assert.ok(redump.a.includes(target)); assert.ok(redump.a.includes('--no-owner')); assert.ok(redump.a.includes('--no-privileges'));
  assert.ok(f.calls.some(x=>x.a.includes('rm') && x.a.includes(target)));
  assert.equal(f.calls.at(-1).a.includes('ps'),true);
}));

test('altered local TOC or archive rendering blocks SQL restoration and still cleans up',()=>withExport(({dir,artifact,restore})=>{
  const f=fixture({renderedSql:'CREATE TABLE public.other(id text);'});
  assert.throws(()=>main(restore,f.run,{},dir),/SQL differs/);
  assert.ok(!f.calls.some(x=>x.a.includes('--single-transaction')));
  assert.ok(f.calls.some(x=>x.a.includes('rm')));
  fs.writeFileSync(path.join(dir,artifact,'toc.txt'),'2; 1 2 TABLE public other owner');
  const g=fixture(); assert.throws(()=>main(restore,g.run,{},dir),/TOC differs/);
  assert.ok(!g.calls.some(x=>x.a.includes('--single-transaction')));
  assert.ok(g.calls.some(x=>x.a.includes('rm')));
}));

test('catalog, restored TOC or DDL differences fail validation and still clean up',()=>withExport(({dir,restore})=>{
  for(const [patch,message] of [
    [{targetInventory:{types:[{name:'unexpected'}]}},/Catalog structures differ/],
    [{restoredToc:'9; 9 9 TABLE public unexpected test'},/object inventory differs/],
    // Simulates a sequence/default/index definition difference invisible to TOC names.
    [{restoredSql:'CREATE TABLE public.cart(id text DEFAULT nextval(\'public.other_seq\'));'},/SQL definitions differ/]
  ]) {
    const f=fixture(patch); assert.throws(()=>main(restore,f.run,{},dir),message);
    assert.ok(f.calls.some(x=>x.a.includes('rm')));
  }
}));

test('unconfirmed creation ID never becomes an inspect or destruction selector',()=>withExport(({dir,restore})=>{
  const f=fixture({invalidCreatedId:true});
  assert.throws(()=>main(restore,f.run,{},dir),/Creation not confirmed; cleanup non validated/);
  assert.ok(!f.calls.some(x=>['start','inspect','rm'].some(c=>x.a[2]===c)));
}));
test('restore error still cleans owned target; ownership mismatch refuses cleanup',()=>withExport(({dir,restore})=>{
  const f=fixture({restoreFailure:true}); assert.throws(()=>main(restore,f.run,{},dir),/failed/); assert.ok(f.calls.some(x=>x.a.includes('rm')));
  const g=fixture({badOwnership:true}); assert.throws(()=>main(restore,g.run,{},dir),/Cleanup refused/); assert.ok(!g.calls.some(x=>x.a.includes('rm')));
}));

test('diagnose checks the fresh target and cleanup without any PostgreSQL access',()=>withExport(({dir,restore})=>{
  const f=fixture(); const diagnostic=[...restore]; diagnostic[0]='diagnose';
  main(diagnostic,f.run,{},dir);
  assert.ok(f.calls.some(x=>x.a.includes('/proc/self/mountinfo')));
  assert.equal(f.calls.some(x=>x.a.includes('psql') || x.a.includes('pg_restore')),false);
  assert.ok(f.calls.some(x=>x.a.includes('rm') && x.a.at(-1)===target));
  assert.equal(f.calls.at(-1).a.includes('ps'),true);
}));

test('empty Docker Mounts requires a conforming live tmpfs; failures clean up before PostgreSQL access',()=>withExport(({dir,restore})=>{
  const empty=s=>{s.Mounts=[];};
  const good=fixture({targetInspect:empty}); main(restore,good.run,{},dir);
  assert.ok(good.calls.some(x=>x.a.includes('--single-transaction')));
  for(const patch of [{mountinfo:''},{mountinfo:'42 1 0:42 / /var/lib/postgresql/data rw - ext4 /dev/x rw'},
    {mountinfo:'42 1 0:42 / /var/lib/postgresql/data ro - tmpfs tmpfs ro'}, {mountFailure:true}]) {
    const f=fixture({...patch,targetInspect:empty});
    assert.throws(()=>main(restore,f.run,{},dir));
    assert.equal(f.calls.some(x=>x.a.includes('pg_isready') || x.a.includes('--single-transaction')),false);
    assert.ok(f.calls.some(x=>x.a.includes('rm')));
    assert.ok(f.calls.at(-1).a.includes('ps'));
  }
  const wrong=fixture({badOwnership:true,targetInspect:empty});
  assert.throws(()=>main(restore,wrong.run,{},dir),/Cleanup refused/);
  assert.equal(wrong.calls.some(x=>x.a.includes('/proc/self/mountinfo')),false);
}));

test('each identity/network/storage field fails closed, including missing metadata',()=>{
  const expected={id:target,nonce:'owner',imageId,name:'temporary'};
  const valid=()=>({Id:target,Name:'/temporary',Image:imageId,Config:{Image:imageId,Labels:{'mvdw.schema.test':'owner'}},
    State:{Running:true},HostConfig:{NetworkMode:'none',Privileged:false,PortBindings:null,Tmpfs:{'/var/lib/postgresql/data':''}},Mounts:[{Type:'tmpfs',Destination:'/var/lib/postgresql/data'}]});
  assert.ok(disposableChecks(valid(),expected).every(x=>x.pass));
  for (const [field,change] of [
    ['Id',s=>s.Id='wrong'],['Name',s=>s.Name='/other'],['Image',s=>s.Image='wrong'],
    ['Config.Image',s=>s.Config.Image='wrong'],['Config.Labels.mvdw.schema.test',s=>s.Config.Labels={}],
    ['State.Running',s=>s.State.Running=false],['HostConfig.NetworkMode',s=>s.HostConfig.NetworkMode='bridge'],
    ['HostConfig.Privileged',s=>s.HostConfig.Privileged=true],
    ['HostConfig.PortBindings',s=>s.HostConfig.PortBindings={'5432/tcp':[{HostPort:'5432'}]}],
    ['Mounts[0].Type',s=>s.Mounts[0].Type='volume'],['Mounts[0].Destination',s=>s.Mounts[0].Destination='/other'],
    ['Mounts.count',s=>delete s.Mounts],['HostConfig.Tmpfs.paths',s=>s.HostConfig.Tmpfs={'/other':''}],['Config.Image',s=>delete s.Config],
    ['HostConfig.NetworkMode',s=>delete s.HostConfig],['State.Running',s=>delete s.State],
    ['HostConfig.Privileged',s=>delete s.HostConfig.Privileged],['HostConfig.PortBindings',s=>delete s.HostConfig.PortBindings]
  ]) {
    const s=valid(); change(s);
    assert.ok(disposableChecks(s,expected).some(x=>x.field===field && !x.pass),field);
    if (!['State.Running','HostConfig.Tmpfs.paths'].includes(field)) assert.ok(disposableChecks(s,expected,true).some(x=>!x.pass),`cleanup: ${field}`);
  }
  assert.ok(disposableChecks(null,expected).every(x=>!x.pass));
});

const retentionSource = `CREATE INDEX "IDX_workflow_execution_updated_at_retention_time" ON public.workflow_execution USING btree (updated_at, retention_time) WHERE ((deleted_at IS NULL) AND (retention_time IS NOT NULL) AND ((state)::text = ANY ((ARRAY['done'::character varying, 'failed'::character varying, 'reverted'::character varying])::text[])))`;
const retentionRestored = retentionSource.replace("(ARRAY['done'::character varying, 'failed'::character varying, 'reverted'::character varying])::text[]", "ARRAY[('done'::character varying)::text, ('failed'::character varying)::text, ('reverted'::character varying)::text]");
const retentionRelations = definition => [...inventory.relations,{schema:'public',name:'workflow_execution',kind:'r',indexes:[definition]}];

// Local, schema-only artifacts. Never contact the source or Docker.
const proofDir=path.join(__dirname,'schema-artifacts','412d8ae9-ac22-4bab-a691-7d7cc7d25b48');
const proofRun='d49b9081378d14485c1ad171e053420d';
test('capture requires explicit restore mode and approved archive',()=>{
  for(const capture of ['r6.3','roles-lab','medusa-isolated']) {
    assert.throws(()=>options([...args('preflight'),'--capture',capture]),/Capture requires/);
    withExport(({restore})=>assert.throws(()=>options([...restore,'--capture',capture]),/Capture requires/));
  }
});

test('real-schema capture runs after verified SQL, and cleanup survives capture failure',
  {skip:!fs.existsSync(path.join(proofDir,`index-evidence-${proofRun}.json`))},()=>{
    const {expectedRestore}=require('./schema-copy.cjs');
    const read=name=>fs.readFileSync(path.join(proofDir,name));
    const manifest=JSON.parse(read('manifest.json'));
    const evidence=JSON.parse(read(`index-evidence-${proofRun}.json`));
    const expected=expectedRestore(manifest.archiveSha,read('review.sql'),read('source-inventory.json'),evidence);
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capture-guards-'));
    const artifact='412d8ae9-ac22-4bab-a691-7d7cc7d25b48';
    fs.mkdirSync(path.join(dir,artifact));
    try {
      for(const name of ['schema.dump','review.sql','toc.txt','source-inventory.json']) fs.copyFileSync(path.join(proofDir,name),path.join(dir,artifact,name));
      fs.writeFileSync(path.join(dir,artifact,'manifest.json'),JSON.stringify({...manifest,engine:'engine-id',imageId}));
      for(const capture of ['r6.3','roles-lab','medusa-isolated']) for(const mode of ['success','catalog-failure','sql-failure','capture-failure']) {
        const f=fixture(); let workerCalls=0, recoveryCalls=0, sqlCompared=false;
        const run=(command,a,opt)=>{
          const ok=stdout=>({status:0,stdout:Buffer.from(stdout)});
          if(command===process.execPath) {
            if(path.basename(a[0])==='medusa-isolated-cleanup.cjs') {
              recoveryCalls++;
              assert.equal(capture,'medusa-isolated'); assert.equal(mode,'capture-failure');
              assert.equal(JSON.parse(opt.input).id,target);
              return {status:0,stdout:Buffer.from('Disposable Medusa removal verified.')};
            }
            workerCalls++;
            assert.equal(path.basename(a[0]),capture==='medusa-isolated'?'medusa-isolated.cjs':capture==='roles-lab'?'capture-roles.cjs':'capture-real.cjs');
            assert.ok(sqlCompared);
            const config=JSON.parse(opt.input);
            assert.equal(config.id,target);
            assert.match(config.db,/^mvdw_schema_it_/);
            assert.equal(opt.env.DATABASE_URL,undefined);
            if(capture==='medusa-isolated' && mode==='capture-failure')return {status:null,error:{code:'ETIMEDOUT'},stdout:Buffer.from('NETWORK_BARRIER=SUCCESS')};
            return {status:mode==='capture-failure'?1:0,stdout:Buffer.from(capture==='medusa-isolated'?'MEDUSA_ISOLATED=SUCCESS\nDisposable Medusa removal verified.':'CAPTURE_R63_REAL_SCHEMA=SUCCESS')};
          }
          if(a.includes('pg_restore') && a.includes('--list')) return ok(read('toc.txt'));
          if(a.includes('pg_restore') && a.includes('--file=-')) {
            const restored=opt.input?.toString()==='PGDMP-restored-fixture';
            if(restored) sqlCompared=true;
            return ok(restored?(mode==='sql-failure'?'different':expected.sql):read('review.sql'));
          }
          if(a.includes('psql') && a.at(-1).includes("'text_equality'")) return ok(JSON.stringify(evidence));
          if(a.includes('psql') && a.at(-1).includes('json_build_object')) return ok(JSON.stringify(mode==='catalog-failure'?{...expected.source,types:[]}:expected.source));
          return f.run(command,a,opt);
        };
        const argv=['restore','--context','desktop-linux','--engine','engine-id','--artifact',artifact,
          '--approved-archive',manifest.archiveSha,'--approved-sql',manifest.sqlSha,'--confirm-target','CREATE-NEW-DISPOSABLE-ONLY','--capture',capture];
        if(mode==='success') main(argv,run,{},dir);
        else assert.throws(()=>main(argv,run,{},dir),mode==='catalog-failure'?/Catalog structures/:mode==='sql-failure'?/SQL definitions/:/Capture validation failed/);
        assert.equal(workerCalls,['success','capture-failure'].includes(mode)?1:0);
        assert.equal(recoveryCalls,capture==='medusa-isolated' && mode==='capture-failure'?1:0);
        assert.ok(f.calls.at(-1).a.includes('ps'));
        assert.ok(f.calls.some(call=>call.a.includes('rm')));
      }
    } finally { fs.rmSync(dir,{recursive:true,force:true}); }
  });
test('reviewed restore changes only the single DDL line and catalog entry, with full fresh evidence required',
  {skip:!fs.existsSync(path.join(proofDir,`index-evidence-${proofRun}.json`))},()=>{
    const read=name=>fs.readFileSync(path.join(proofDir,name));
    const {expectedRestore}=require('./schema-copy.cjs');
    const archiveSha=JSON.parse(read('manifest.json')).archiveSha;
    const review=read('review.sql'), inventoryBytes=read('source-inventory.json');
    const evidence=JSON.parse(read(`index-evidence-${proofRun}.json`));
    const expected=e=>expectedRestore(archiveSha,review,inventoryBytes,e);
    const result=expected(evidence);
    const restored=JSON.parse(read(`restored-${proofRun}.json`));
    for(const key of ['relations','types','extensions']) assert.deepEqual(result.source[key],restored[key]);
    assert.equal(result.sql,stableSql(review).replace(retentionSource+';',retentionRestored+';'));
    assert.throws(()=>expected(null),/evidence/);
    for(const change of [
      e=>{e.index.properties.indisvalid=false;},
      e=>{e.index.properties.indpred=e.index.properties.indpred.replace(':opno 98',':opno 99');},
      e=>{e.index.properties.indpred=e.index.properties.indpred.replace(':inputcollid 100',':inputcollid 0');},
      e=>{e.index.opclasses.reverse();},
      e=>{e.index.definition=e.index.definition.replace("'done'","'other'");}
    ]) {
      const altered=structuredClone(evidence);
      change(altered);
      assert.throws(()=>expected(altered),/evidence/);
    }
  });

test('R6.4.22 identical index is accepted; unproved cast distribution and real changes stay refused',()=>{
  const changes={
    'cast distribution without full index evidence':retentionRestored,
    'expression':retentionSource.replace("'done'", "'other'"),
    'predicate':retentionSource.replace('deleted_at IS NULL','deleted_at IS NOT NULL'),
    'type':retentionSource.replace("'done'::character varying", "'done'::character(4)"),
    'collation':retentionSource.replace('(state)::text', '(state)::text COLLATE "C"'),
    'key order':retentionSource.replace('(updated_at, retention_time)', '(retention_time, updated_at)'),
    'method':retentionSource.replace('USING btree','USING brin'),
    'unique':retentionSource.replace('CREATE INDEX','CREATE UNIQUE INDEX'),
    'opclass':retentionSource.replace('updated_at,','updated_at timestamp_minmax_ops,'),
    'sort order':retentionSource.replace('updated_at,','updated_at DESC,'),
    'null ordering':retentionSource.replace('updated_at,','updated_at NULLS FIRST,'),
    'included column':retentionSource.replace(' WHERE ', ' INCLUDE (state) WHERE ')
  };
  withExport(({dir,restore})=>{
    const good=fixture({targetInventory:{relations:retentionRelations(retentionSource)}});
    main(restore,good.run,{},dir);
    assert.ok(good.calls.some(x=>x.a.includes('pg_dump')));
    for(const [label,definition] of Object.entries(changes)) {
      const f=fixture({targetInventory:{relations:retentionRelations(definition)}});
      assert.throws(()=>main(restore,f.run,{},dir),/Catalog structures differ/,label);
      assert.equal(f.calls.some(x=>x.a.includes('pg_dump')),false,label);
      assert.ok(f.calls.at(-1).a.includes('ps'),label);
      assert.notEqual(stableSql(retentionSource+';'),stableSql(definition+';'),label);
    }
  },{inventory:{relations:retentionRelations(retentionSource)}});
});

test('R6.4.22 optional evidence is read-only, separate from inventory and cannot authorize a mismatch',()=>withExport(({dir,artifact,restore})=>{
  const original=fs.readFileSync(path.join(dir,artifact,'source-inventory.json'));
  const pre=fixture();
  main([...args('preflight'),'--artifact',artifact,'--index-evidence','workflow-retention'],pre.run,{},dir);
  const sourceRead=pre.calls.find(x=>x.a.at(-1).includes?.("'text_equality'"));
  assert.ok(sourceRead.a.some(x=>x.startsWith('PGOPTIONS=-c default_transaction_read_only=on')));
  const drift=fixture({inventory:{server_version_num:150011}});
  assert.throws(()=>main([...args('preflight'),'--artifact',artifact,'--index-evidence','workflow-retention'],drift.run,{},dir),/Source inventory changed/);
  assert.equal(drift.calls.some(x=>x.a.at(-1).includes?.("'text_equality'")),false);
  for(const failure of [false,true]) {
    const f=fixture({evidenceFailure:failure,targetInventory:{types:[{name:'changed'}]}});
    assert.throws(()=>main([...restore,'--index-evidence','workflow-retention'],f.run,{},dir),failure?/Docker operation failed/:/Catalog structures differ/);
    const query=f.calls.find(x=>x.a.at(-1).includes?.("'text_equality'"));
    assert.match(query.a.at(-1),/BEGIN READ ONLY;/);
    assert.ok(query.a.includes('ON_ERROR_STOP=1'));
    assert.ok(f.calls.at(-1).a.includes('ps'));
    assert.equal(f.calls.some(x=>x.a.includes('pg_dump')),false);
  }
  assert.deepEqual(fs.readFileSync(path.join(dir,artifact,'source-inventory.json')),original);
  assert.equal(fs.readdirSync(path.join(dir,artifact)).filter(n=>n.startsWith('index-evidence-')).length,1);
  assert.throws(()=>options([...args('export'),'--index-evidence','workflow-retention']),/Index evidence requires/);
  assert.throws(()=>options([...restore,'--index-evidence','other']),/Index evidence requires/);
}));
