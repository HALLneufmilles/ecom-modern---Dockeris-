'use strict';
// Experimental schema restore and optional isolated R6.3 capture tests.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.join(__dirname, 'schema-artifacts');
const inventorySql = fs.readFileSync(path.join(__dirname, 'schema-inventory.sql'), 'utf8');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
// Patched pg_restore generates fresh psql restriction tokens on each rendering.
// Ignore only those tokens when comparing otherwise byte-identical SQL.
const stableSql = b => b.toString('utf8').replace(/^(\\(?:un)?restrict) [A-Za-z0-9]+\r?$/gm,'$1 REVIEWED_TOKEN');
function need(ok, message) { if (!ok) throw new Error(message); }

// R6.4.22: replay only the reviewed PG 15.19 restore of this immutable export.
// The evidence digest includes the complete predicate tree, locale and index flags.
const retentionArchiveSha='a3664e8b316199059cdd92e4387dc429396ac6226df583100a649c950f424fb2';
function expectedRestore(archiveSha, review, inventoryBytes, evidence) {
  const source=JSON.parse(inventoryBytes);
  let sql=stableSql(review);
  if (archiveSha===retentionArchiveSha) {
    need(sha(review)==='be4e617e6cfdf6340946fe79958097635a7ee6857c8e813ebdc889a8e5fd00be' &&
      sha(inventoryBytes)==='5b8eb1384a7a4c9a960a8527cf345061530b33c18539cee016ef5ea2a3f48650',
      'Reviewed source SQL or catalog changed');
    need(evidence && sha(JSON.stringify(evidence))==='66adfe57e0253c801811668196c9894a93dbc4e367a4f269ca22aeb8809ed7b9',
      'Reviewed workflow index evidence absent or different');
    const indexes=source.relations[155].indexes;
    const statement=indexes[7]+';';
    const lines=sql.split('\n');
    const position=lines.indexOf(statement);
    need(position>=0 && position===lines.lastIndexOf(statement),'Reviewed index statement missing or ambiguous');
    indexes[7]=evidence.index.definition;
    lines[position]=indexes[7]+';';
    sql=lines.join('\n');
  }
  return {source,sql};
}
// Diagnostic only: retain the exact acceptance predicate, including array order.
// Definitions/defaults/enum labels may contain secrets: report hashes, never SQL.
function catalogDiff(source, restored) {
  const categories={};
  const safe=value=>value===undefined ? {missing:true} :
    value===null || typeof value==='boolean' || typeof value==='number' ? value :
    {sha256:sha(JSON.stringify(value)),bytes:Buffer.byteLength(JSON.stringify(value))};
  for (const category of ['relations','types','extensions']) {
    const differences=[];
    function visit(a,b,field,object) {
      if (JSON.stringify(a)===JSON.stringify(b)) return;
      if (a && b && typeof a==='object' && typeof b==='object' && Array.isArray(a)===Array.isArray(b)) {
        const keys=[...new Set([...Object.keys(a),...Object.keys(b)])];
        if (!Array.isArray(a)) keys.sort();
        const before=differences.length;
        for (const key of keys) {
          const item=category!=='extensions' && field===category ? {
            expected:{schema:a[key]?.schema,name:a[key]?.name},
            actual:{schema:b[key]?.schema,name:b[key]?.name}
          } : object;
          visit(a[key],b[key],`${field}.${key}`,item);
        }
        // JSON property order alone also fails the existing strict predicate.
        if (differences.length===before) differences.push({field,object,reason:'serialization-order',expected:safe(a),actual:safe(b)});
      } else differences.push({field,object,expected:safe(a),actual:safe(b)});
    }
    visit(source[category],restored[category],category);
    categories[category]={expectedCount:Array.isArray(source[category])?source[category].length:null,
      actualCount:Array.isArray(restored[category])?restored[category].length:null,
      differenceCount:differences.length,differences};
  }
  return {phase:'catalog comparison before cleanup',values:'Non-scalar values redacted as SHA256 of JSON; array positions preserved',categories};
}
function options(args) {
  const o = { mode: args[0] };
  need(['identify','preflight','export','restore','diagnose'].includes(o.mode), 'Mode: identify | preflight | export | restore | diagnose');
  const allowed = ['context','engine','source','project','confirm-source','image','artifact','approved-archive','approved-sql','confirm-target','index-evidence','capture','compensation-only','recovery-only','collection-only','guest-only','guest-access-only','guest-view-only','guest-exchange-only','guest-stock-only','limits-only','channel-only'];
  for (let i=1; i<args.length; i+=2) {
    const k=args[i].replace(/^--/,'');
    need(args[i]===`--${k}` && allowed.includes(k) && args[i+1] && !o[k], 'Unknown, duplicate or missing argument');
    o[k]=args[i+1];
  }
  if (o['index-evidence']) need(o['index-evidence']==='workflow-retention' && ['preflight','restore'].includes(o.mode), 'Index evidence requires preflight or restore and workflow-retention');
  if (o.capture) need(['r6.3','roles-lab','medusa-isolated'].includes(o.capture) && o.mode==='restore' && o['approved-archive']===retentionArchiveSha,'Capture requires the reviewed Medusa restore');
  if (o['compensation-only']) need(o['compensation-only']==='true' && o.capture==='medusa-isolated','Invalid compensation-only scope');
  if (o['recovery-only']) need(o['recovery-only']==='true' && o.capture==='medusa-isolated' && !o['compensation-only'],'Invalid recovery-only scope');
  if (o['collection-only']) need(o['collection-only']==='true' && o.capture==='medusa-isolated' && !o['compensation-only'] && !o['recovery-only'],'Invalid collection-only scope');
  if (o['guest-only']) need(o['guest-only']==='true' && o.capture==='medusa-isolated' && !o['compensation-only'] && !o['recovery-only'] && !o['collection-only'],'Invalid guest-only scope');
  if (o['guest-access-only']) need(o['guest-access-only']==='true' && o.capture==='medusa-isolated' && !['guest-only','collection-only','recovery-only','compensation-only'].some(k=>o[k]),'Invalid guest-access-only scope');
  if(o['guest-view-only']) need(o['guest-view-only']==='true' && o['guest-access-only']==='true','Guest view requires isolated guest access scope');
  if(o['guest-exchange-only']) need(o['guest-exchange-only']==='true' && o['guest-access-only']==='true' && !o['guest-view-only'],'Guest exchange requires isolated guest access scope');
  if(o['guest-stock-only']) need(o['guest-stock-only']==='true' && o['guest-only']==='true','Guest stock requires isolated guest scope');
  if(o['limits-only']) need(o['limits-only']==='true' && o.capture==='medusa-isolated' && !['compensation-only','recovery-only','collection-only','guest-only','guest-access-only','guest-view-only','guest-exchange-only','guest-stock-only','index-evidence'].some(k=>o[k]),'Limits lab requires an exclusive isolated scope');
  if(o['channel-only']) need(o['channel-only']==='true' && o['limits-only']==='true','Channel lab requires limits isolation');
  need(/^[\w.-]+$/.test(o.context || ''), 'Explicit Docker context required');
  if (o.mode !== 'identify') need(o.engine && !/\s/.test(o.engine), 'Expected engine ID required');
  if (['preflight','export'].includes(o.mode)) {
    need(/^[a-f0-9]{64}$/.test(o.source || ''), 'Full source container ID required');
    need(/^[\w.-]+$/.test(o.project || ''), 'Expected Compose project required');
    need(o['confirm-source']===`${o.source}/medusa`, 'Explicit source/database confirmation required');
  }
  if (['restore','diagnose'].includes(o.mode)) {
    need(/^[a-f0-9]{64}$/.test(o['approved-archive'] || '') && /^[a-f0-9]{64}$/.test(o['approved-sql'] || ''), 'Both reviewed SHA256 values required');
    need(o['confirm-target']==='CREATE-NEW-DISPOSABLE-ONLY', 'New disposable target confirmation required');
  }
  return o;
}
function allowedToc(toc) {
  const entries=toc.split(/\r?\n/).filter(l=>l && !l.startsWith(';'));
  need(entries.length>0, 'Empty archive');
  // Deliberately narrow: executable objects, extensions, foreign access, views,
  // policies, event triggers, publications and unknown object kinds block restore.
  const allowed=/^\d+; \d+ \d+ (?:SCHEMA|TABLE ATTACH|TABLE|SEQUENCE OWNED BY|SEQUENCE|TYPE|DEFAULT|CONSTRAINT|FK CONSTRAINT|INDEX ATTACH|INDEX) (?:public|-) /;
  need(entries.every(l=>allowed.test(l)), 'Unreviewed/unsupported archive object; stop for targeted analysis');
}
// Compare the same pg_restore inventory method, excluding only catalog OIDs,
// archive header metadata and the deliberately replaced owner.
function tocObjects(toc) {
  allowedToc(toc);
  return toc.split(/\r?\n/).filter(l=>l && !l.startsWith(';'))
    .map(l=>l.replace(/^\d+; \d+ \d+ /,'').replace(/ \S+$/,'')).sort();
}
// Explicit allowlist only: never serialize inspect, Config.Env or SQL.
// Keep the running-target and pre-start cleanup mount requirements distinct.
function disposableChecks(s, {id, nonce, imageId, name}, cleanup=false) {
  const checks=[];
  const add=(field, expected, actual, pass=actual===expected)=>checks.push({field,expected,actual:actual===undefined?'MISSING':actual,pass});
  add('Id',id,s?.Id);
  add('Config.Labels.mvdw.schema.test',nonce,s?.Config?.Labels?.['mvdw.schema.test']);
  add('Image',imageId,s?.Image);
  add('Config.Image',imageId,s?.Config?.Image);
  add('Name',`/${name}`,s?.Name);
  if (!cleanup) add('State.Running',true,s?.State?.Running);
  add('HostConfig.NetworkMode','none',s?.HostConfig?.NetworkMode);
  add('HostConfig.Privileged',false,s?.HostConfig?.Privileged);
  const ports=s?.HostConfig?.PortBindings;
  add('HostConfig.PortBindings','null or empty object',ports===null?null:ports && Object.keys(ports),
    ports===null || (!!ports && typeof ports==='object' && !Array.isArray(ports) && Object.keys(ports).length===0));
  const mounts=s?.Mounts;
  add('Mounts.count','0 or 1',Array.isArray(mounts)?mounts.length:undefined,
    Array.isArray(mounts) && mounts.length<=1);
  if (Array.isArray(mounts)) mounts.forEach((x,i)=>{
    add(`Mounts[${i}].Type`,'tmpfs',x?.Type);
    add(`Mounts[${i}].Destination`,'/var/lib/postgresql/data',x?.Destination);
  });
  if (!cleanup) {
    const tmpfs=s?.HostConfig?.Tmpfs;
    const paths=tmpfs && typeof tmpfs==='object' && !Array.isArray(tmpfs) ? Object.keys(tmpfs) : undefined;
    add('HostConfig.Tmpfs.paths','/var/lib/postgresql/data only',paths,
      !!paths && paths.length===1 && paths[0]==='/var/lib/postgresql/data');
  }
  return checks;
}
function checkLiveTmpfs(mountinfo) {
  need(typeof mountinfo==='string' && mountinfo.length>0,'Live mountinfo unavailable; tmpfs cannot be verified');
  const entries=mountinfo.split(/\r?\n/).filter(Boolean).flatMap(line=>{
    const parts=line.split(' - ');
    if(parts.length!==2) return [];
    const left=parts[0].trim().split(/\s+/), right=parts[1].trim().split(/\s+/);
    if(left.length<6 || right.length<1) return [];
    return [{dest:left[4],options:left[5].split(','),fs:right[0]}];
  }).filter(e=>e.dest==='/var/lib/postgresql/data');
  need(entries.length===1 && entries[0].fs==='tmpfs' && entries[0].options.includes('rw'),
    'Live tmpfs missing/incorrect: /var/lib/postgresql/data');
}
function reportDisposable(s, checks, phase, engine) {
  console.error(JSON.stringify({phase,engine,checks,
    // The declaration is separate from the kernel's live mount proof.
    declaredTmpfsPaths:s?.HostConfig?.Tmpfs ? Object.keys(s.HostConfig.Tmpfs) : 'MISSING',
    failedFields:checks.filter(x=>!x.pass).map(x=>x.field)},null,2));
}
function main(args, run = spawnSync, env = process.env, artifactsRoot = root) {
  const o=options(args);
  for (const k of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']) need(!env[k], `Ambiguous Docker override: ${k}`);
  // Only host execution essentials are inherited; no PG*, DATABASE_URL or DB_*.
  const cleanEnv={};
  for (const k of ['PATH','Path','SystemRoot','WINDIR','USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP','ProgramData']) if (env[k]) cleanEnv[k]=env[k];
  function call(a, input, extraEnv) {
    const r=run('docker', a, { input, env:{...cleanEnv,...extraEnv}, maxBuffer:64*1024*1024, timeout:60000, windowsHide:true });
    // Never echo stderr/arguments: dumps/defaults or server errors may contain secrets.
    need(!r.error && r.status===0, 'Docker operation failed or timed out; no automatic retry');
    return Buffer.from(r.stdout || '');
  }
  const txt=(a,input)=>call(a,input).toString('utf8').trim();
  const endpoint=txt(['context','inspect',o.context,'--format','{{.Endpoints.docker.Host}}']);
  need(['npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine'].includes(endpoint), 'Remote/unknown Docker endpoint refused');
  const d=(a,input,extraEnv)=>call(['--context',o.context,...a],input,extraEnv);
  const t=(a,input)=>d(a,input).toString('utf8').trim();
  const engine=t(['info','--format','{{.ID}}']);
  need(engine && t(['info','--format','{{.OSType}}'])==='linux', 'Local Linux Engine required');
  need(o.mode==='identify' || engine===o.engine, 'Engine identity mismatch');
  if (o.mode==='identify') {
    console.log(JSON.stringify({context:o.context,endpoint,engine},null,2));
    console.log(t(['ps','--no-trunc','--filter','label=com.docker.compose.service=postgres','--format','{{.ID}} | {{.Names}} | {{.Image}} | {{.Label "com.docker.compose.project"}}']));
    return;
  }
  const inspect=id=>JSON.parse(t(['inspect','--format','{{json .}}',id])); // Never print Config.Env.
  const imageInfo=image=>JSON.parse(t(['image','inspect','--format','{{json .}}',image]));
  const exec=(id,cmd,input,readonly=true)=>d(['exec','-i',id,'env','-i','PATH=/usr/local/bin:/usr/bin:/bin',
    ...(readonly ? ['PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=15000 -c lock_timeout=3000 -c search_path=public,pg_catalog'] : ['PGOPTIONS=-c search_path=public,pg_catalog']),...cmd],input);
  const psql=(id,db,sql,readonly=true)=>exec(id,['psql','-X','-q','-w','-h','/var/run/postgresql','-U',readonly?'medusa':'mvdw_schema_test','-d',db,'-A','-t','-v','ON_ERROR_STOP=1','-c',sql],undefined,readonly).toString('utf8').trim();
  const indexEvidence=(id,db,readonly)=>JSON.parse(psql(id,db,
    fs.readFileSync(path.join(__dirname,'workflow-index-evidence.sql'),'utf8'),readonly));
  if (['preflight','export'].includes(o.mode)) {
    const s=inspect(o.source);
    need(s.Id===o.source && s.Name==='/ecom-modern-postgres' && s.State.Running && !s.HostConfig.Privileged && s.HostConfig.NetworkMode!=='host', 'Source identity/state differs from declared Compose');
    need(s.Config.Labels?.['com.docker.compose.project']===o.project && s.Config.Labels?.['com.docker.compose.service']==='postgres', 'Source Compose labels mismatch');
    const inv=JSON.parse(psql(o.source,'medusa',inventorySql));
    need(inv.database==='medusa' && inv.user==='medusa', 'Source database/user mismatch');
    const major=Math.floor(inv.server_version_num/10000);
    const dumpVersion=exec(o.source,['pg_dump','--version']).toString('utf8').trim();
    const dumpMajor=Number(dumpVersion.match(/PostgreSQL\) (\d+)\./)?.[1]);
    const restoreVersion=exec(o.source,['pg_restore','--version']).toString('utf8').trim();
    const restoreMajor=Number(restoreVersion.match(/PostgreSQL\) (\d+)\./)?.[1]);
    need(major===dumpMajor && major===restoreMajor, 'Source server/pg_dump/pg_restore major mismatch');
    // A version change from R6.3's image must be explicitly selected after review.
    const image=o.image || 'postgres:15-alpine';
    need(/^postgres:(15|16|17)-alpine$/.test(image) && image===`postgres:${major}-alpine`, `Source major ${major}: target image adaptation needs review (supported preparation: majors 15-17)`);
    const im=imageInfo(image); // Local inspection only; no pull.
    need(im.Id===s.Image, 'Target local image must equal source immutable image ID; stop for image review');
    const tables=(inv.relations || []).filter(x=>['r','p'].includes(x.kind));
    need(['cart','order','payment_collection','payment_session'].every(n=>tables.some(x=>x.schema==='public' && x.name===n)), 'Expected Medusa tables absent; source not established');
    console.log(JSON.stringify({source:o.source,database:inv.database,user:inv.user,serverVersion:inv.server_version_num,dumpVersion,restoreVersion,image,imageId:im.Id,tableCount:tables.length,extensions:inv.extensions},null,2));
    if (o.mode==='preflight') {
      if (o['index-evidence']) {
        need(o.artifact && /^[a-f0-9-]{36}$/.test(o.artifact),'Artifact UUID required for source evidence');
        const recorded=JSON.parse(fs.readFileSync(path.join(artifactsRoot,o.artifact,'source-inventory.json'),'utf8'));
        need(JSON.stringify(inv)===JSON.stringify(recorded),'Source inventory changed since export; index evidence cannot establish historical equivalence');
        console.log(JSON.stringify({phase:'source index evidence; not equivalence approval',evidence:indexEvidence(o.source,'medusa',true)},null,2));
      }
      return;
    }
    // Exclusive, ignored local output; failure retains partial evidence, never overwrites.
    fs.mkdirSync(artifactsRoot,{recursive:true});
    const dir=path.join(artifactsRoot,crypto.randomUUID()); fs.mkdirSync(dir);
    const archive=exec(o.source,['pg_dump','-w','-h','/var/run/postgresql','-U','medusa','-d','medusa','--schema-only','--format=custom','--no-owner','--no-privileges','--no-comments','--no-security-labels','--lock-wait-timeout=3s']);
    need(archive.subarray(0,5).toString()==='PGDMP','Invalid custom archive');
    const toc=exec(o.source,['pg_restore','--list'],archive).toString('utf8');
    const sql=exec(o.source,['pg_restore','--schema-only','--no-owner','--no-privileges','--file=-'],archive);
    fs.writeFileSync(path.join(dir,'schema.dump'),archive,{flag:'wx'});
    fs.writeFileSync(path.join(dir,'review.sql'),sql,{flag:'wx'});
    fs.writeFileSync(path.join(dir,'toc.txt'),toc,{flag:'wx'});
    fs.writeFileSync(path.join(dir,'source-inventory.json'),JSON.stringify(inv,null,2),{flag:'wx'});
    const manifest={source:o.source,project:o.project,engine,major,image,imageId:im.Id,archiveSha:sha(archive),sqlSha:sha(sql)};
    fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest,null,2),{flag:'wx'});
    console.log(`Export local: ${dir}\nArchive SHA256: ${manifest.archiveSha}\nSQL SHA256: ${manifest.sqlSha}\nSTOP: examination ChatGPT/user required before restoration. Do not publish review.sql unredacted.`);
    return;
  }
  need(o.artifact && /^[a-f0-9-]{36}$/.test(o.artifact), 'Artifact UUID required');
  const dir=path.join(artifactsRoot,o.artifact);
  const m=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
  const archive=fs.readFileSync(path.join(dir,'schema.dump'));
  const review=fs.readFileSync(path.join(dir,'review.sql'));
  need(sha(archive)===o['approved-archive'] && sha(archive)===m.archiveSha && sha(review)===o['approved-sql'] && sha(review)===m.sqlSha,'Reviewed export hashes mismatch');
  need(m.engine===engine && /^postgres:(15|16|17)-alpine$/.test(m.image) && m.image===`postgres:${m.major}-alpine`,'Export/engine/image mismatch');
  const im=imageInfo(m.image);
  need(im.Id===m.imageId && im.Os==='linux','Reviewed local image absent/changed; no download');
  need(JSON.stringify(Object.keys(im.Config?.Volumes || {}).sort())===JSON.stringify(['/var/lib/postgresql/data']), 'Unexpected image volumes; refusing creation of persistent storage');
  const reviewedToc=fs.readFileSync(path.join(dir,'toc.txt'),'utf8');
  allowedToc(reviewedToc);
  const nonce=crypto.randomBytes(16).toString('hex');
  const name=`mvdw-schema-pg-${nonce.slice(0,8)}`;
  const db=`mvdw_schema_it_${nonce.slice(0,8)}`;
  let id;
  const owned=()=>{
    const s=inspect(id);
    const expected={id,nonce,imageId:im.Id,name};
    const checks=disposableChecks(s,expected);
    if (o.mode==='diagnose' || checks.some(x=>!x.pass)) reportDisposable(s,checks,'before PostgreSQL access / before cleanup',engine);
    need(checks.every(x=>x.pass), 'Disposable ownership/network/mount identity failed');
    // Only inspect inside the container after its complete Docker identity is verified.
    checkLiveTmpfs(d(['exec',id,'/bin/cat','/proc/self/mountinfo']).toString('utf8'));
  };
  function captureWorker() {
      owned();
      const worker=o.capture==='medusa-isolated'?'medusa-isolated.cjs':o.capture==='roles-lab'?'capture-roles.cjs':'capture-real.cjs';
      const result=run(process.execPath,[path.join(__dirname,worker)],{
        input:JSON.stringify({context:o.context,engine,id,nonce,imageId:im.Id,name,db,compensationOnly:o['compensation-only']==='true',recoveryOnly:o['recovery-only']==='true',collectionOnly:o['collection-only']==='true',guestOnly:o['guest-only']==='true',guestAccessOnly:o['guest-access-only']==='true',guestViewOnly:o['guest-view-only']==='true',guestExchangeOnly:o['guest-exchange-only']==='true',guestStockOnly:o['guest-stock-only']==='true',limitsOnly:o['limits-only']==='true',channelOnly:o['channel-only']==='true'}),
        env:cleanEnv,timeout:o.capture==='medusa-isolated'?600000:90000,maxBuffer:1024*1024,windowsHide:true
      });
      console.log(Buffer.from(result.stdout || '').toString('utf8').trim());
      // Never print arbitrary child stderr: assertions/libraries may include URLs.
      for(const line of Buffer.from(result.stderr || '').toString('utf8').split(/\r?\n/))
        if (/^MEDUSA_WORKER_(?:STAGE=[a-z0-9-]+|FAILED stage=[a-z0-9-]+ code=[A-Z0-9_]{1,40})$/.test(line)) console.log(line);
      if (o.capture==='medusa-isolated' && (result.error || result.status!==0))
        console.log(`MEDUSA_WORKER_EXIT status=${Number.isInteger(result.status)?result.status:'none'} code=${['ETIMEDOUT','ENOBUFS','EACCES','ENOENT'].includes(result.error?.code)?result.error.code:'UNKNOWN'}`);
      if(o.capture==='medusa-isolated' && !Buffer.from(result.stdout||'').toString().includes('Disposable Medusa removal verified.')) {
        const recovery=run(process.execPath,[path.join(__dirname,'medusa-isolated-cleanup.cjs')],{
          input:JSON.stringify({context:o.context,engine,id,nonce}),env:cleanEnv,timeout:120000,maxBuffer:1024*1024,windowsHide:true
        });
        const absent=Buffer.from(recovery.stdout||'').toString().split(/\r?\n/).includes('Disposable Medusa removal verified.');
        if(!recovery.error && recovery.status===0 && absent)console.log('Disposable Medusa removal verified.');
        else console.log('MEDUSA_RECOVERY_REFUSED: cleanup not verified.');
        need(!recovery.error && recovery.status===0 && absent,'Medusa cleanup not verified; manual controlled recovery required');
      }
      need(!result.error && result.status===0,'Capture validation failed; disposable cleanup follows');
      owned();
  }
  try {
    // Docker create is exclusive: never attach to or reuse a pre-existing container.
    try {
      const created=d(['create','--pull=never','--name',name,'--label',`mvdw.schema.test=${nonce}`,'--network=none','--tmpfs','/var/lib/postgresql/data','--env','POSTGRES_USER=mvdw_schema_test','--env','POSTGRES_DB=postgres','--env','POSTGRES_PASSWORD',im.Id],undefined,{POSTGRES_PASSWORD:crypto.randomBytes(32).toString('hex')}).toString('utf8').trim();
      need(/^[a-f0-9]{64}$/.test(created),'Creation did not return full owned ID');
      id=created;
    } catch {
      throw new Error(`Creation not confirmed; cleanup non validated. Inspect only ${name}, ownership label mvdw.schema.test=${nonce}; never remove on name alone.`);
    }
    console.log(`Disposable target: ${name}; ID ${id}; database ${db}; ownership mvdw.schema.test=${nonce}`);
    d(['start',id]); owned();
    if (o.mode==='diagnose') {
      console.log('DIAGNOSTIC ONLY: identity accepted; no PostgreSQL command or restoration executed; cleanup follows.');
      return;
    }
    let ready=false;
    for(let i=0;i<30;i++) {
      // pg_isready failure is expected during initialization; never retry restore.
      try { exec(id,['pg_isready','-h','127.0.0.1','-U','mvdw_schema_test','-d','postgres'],undefined,false); ready=true; break; }
      catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,1000); }
    }
    need(ready,'Disposable PostgreSQL not ready'); owned();
    const actual=Number(psql(id,'postgres',"SELECT current_setting('server_version_num')::int",false));
    need(Math.floor(actual/10000)===m.major,'Restoration server major mismatch');
    if(o['limits-only']) {
      // Empty, networkless disposable database: no Medusa archive restoration.
      psql(id,'postgres',`CREATE DATABASE "${db}" TEMPLATE template0`,false); owned();
      need(psql(id,db,'SELECT current_database()',false)===db,'Disposable limits database mismatch');
      captureWorker();
      console.log('GUEST_LIMITS_ONLY=SUCCESS');return;
    }
    const toc=exec(id,['pg_restore','--list'],archive,false).toString('utf8'); allowedToc(toc);
    need(toc===reviewedToc,'Archive TOC differs from local review');
    const rendered=exec(id,['pg_restore','--schema-only','--no-owner','--no-privileges','--file=-'],archive,false);
    need(stableSql(rendered)===stableSql(review),'Archive SQL differs from reviewed SQL');
    // A fresh template0 database in this invocation's fresh, networkless container only.
    psql(id,'postgres',`CREATE DATABASE "${db}" TEMPLATE template0`,false); owned();
    need(psql(id,db,'SELECT current_database()',false)===db,'Disposable database mismatch');
    exec(id,['pg_restore','-w','-h','/var/run/postgresql','-U','mvdw_schema_test','-d',db,'--schema-only','--no-owner','--no-privileges','--exit-on-error','--single-transaction'],archive,false);
    const inv=JSON.parse(psql(id,db,inventorySql,false));
    fs.writeFileSync(path.join(dir,`restored-${nonce}.json`),JSON.stringify(inv,null,2),{flag:'wx'});
    let evidence;
    if (o['index-evidence'] || m.archiveSha===retentionArchiveSha) {
      owned();
      evidence=indexEvidence(id,db,false);
      fs.writeFileSync(path.join(dir,`index-evidence-${nonce}.json`),JSON.stringify(evidence,null,2),{flag:'wx'});
      console.log(JSON.stringify({phase:'restored index evidence; not equivalence approval',evidence},null,2));
    }
    const expected=expectedRestore(m.archiveSha,review,fs.readFileSync(path.join(dir,'source-inventory.json')),evidence);
    const source=expected.source;
    const catalogsMatch=JSON.stringify(source.relations)===JSON.stringify(inv.relations) && JSON.stringify(source.types)===JSON.stringify(inv.types) && JSON.stringify(source.extensions)===JSON.stringify(inv.extensions);
    if (!catalogsMatch) console.error(JSON.stringify(catalogDiff(source,inv),null,2));
    need(catalogsMatch,'Catalog structures differ; capture not authorized');
    // Re-export only the disposable database. This additionally checks sequence
    // definitions/ownership and other DDL not covered by schema-inventory.sql.
    // Same immutable tool image, same dump flags, same rendering; fail closed on
    // any difference other than the existing psql restriction-token exception.
    owned();
    const restoredArchive=exec(id,['pg_dump','-w','-h','/var/run/postgresql','-U','mvdw_schema_test','-d',db,'--schema-only','--format=custom','--no-owner','--no-privileges','--no-comments','--no-security-labels','--lock-wait-timeout=3s'],undefined,false);
    const restoredToc=exec(id,['pg_restore','--list'],restoredArchive,false).toString('utf8');
    need(JSON.stringify(tocObjects(toc))===JSON.stringify(tocObjects(restoredToc)),'Restored archive object inventory differs');
    const restoredSql=exec(id,['pg_restore','--schema-only','--no-owner','--no-privileges','--file=-'],restoredArchive,false);
    need(stableSql(restoredSql)===expected.sql,'Restored SQL definitions differ from reviewed SQL');
    console.log(`Schema catalogs, ${tocObjects(toc).length} TOC objects and SQL definitions match; tables: ${inv.relations.filter(x=>['r','p'].includes(x.kind)).length}; normalized SQL SHA256: ${sha(stableSql(restoredSql))}.`);
    console.log(o.capture ? `Verified restore complete; capture experiment ${o.capture} follows.` : 'Restore-only validation complete; cleanup follows.');
    if (o.capture) captureWorker();
  } finally {
    if(id) {
      // Cleanup is an error, not a warning, if identity/disappearance cannot be proved.
      const s=inspect(id);
      // A container that failed before start may have no mounted tmpfs yet.
      // Refuse deletion on any unexpected mount, image, name, network or label.
      const expected={id,nonce,imageId:im.Id,name};
      const checks=disposableChecks(s,expected,true);
      if (checks.some(x=>!x.pass)) reportDisposable(s,checks,'cleanup refused',engine);
      need(checks.every(x=>x.pass),
        'Cleanup refused: disposable identity or mounts differ; manual inspection required');
      // --volumes also removes any anonymous volumes attached to THIS container.
      d(['rm','--force','--volumes',id]);
      need(!t(['ps','--all','--quiet','--no-trunc','--filter',`id=${id}`]),'Container disappearance not confirmed');
      console.log('Disposable container removal verified.');
    }
  }
  console.log('SUCCESS: real schema restoration and disposable cleanup completed.');
}
module.exports={main,options,allowedToc,tocObjects,sha,stableSql,disposableChecks,checkLiveTmpfs,catalogDiff,expectedRestore};
if(require.main===module) { try { main(process.argv.slice(2)); } catch(e) { console.error(`BLOQUE: ${e.message}`); process.exitCode=1; } }
