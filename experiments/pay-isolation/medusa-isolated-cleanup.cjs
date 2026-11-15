'use strict';
// Recovery also works after the PostgreSQL namespace owner has been removed.
// No database connection, startup, dependency audit or .env read.
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {verify}=require('./medusa-isolated.cjs');
function cleanup(t,run=spawnSync,env=process.env) {
  assert.match(t.nonce,/^[a-f0-9]{32}$/); assert.match(t.id,/^[a-f0-9]{64}$/);
  assert.match(t.context,/^[\w.-]+$/); assert.ok(typeof t.engine==='string' && t.engine.length>0);
  for(const key of ['DOCKER_HOST','DOCKER_CONTEXT','DOCKER_TLS_VERIFY','DOCKER_CERT_PATH']) assert.ok(!env[key]);
  const clean={};for(const key of ['PATH','Path','SystemRoot','WINDIR','USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP']) if(env[key])clean[key]=env[key];
  const d=args=>{
    const r=run('docker',['--context',t.context,...args],{env:clean,timeout:10000,maxBuffer:1024*1024,windowsHide:true});
    assert.ok(!r.error && r.status===0,'Cleanup Docker operation failed; no blind retry');
    return Buffer.from(r.stdout||'').toString().trim();
  };
  const engine=()=>{
    assert.ok(['npipe:////./pipe/docker_engine','npipe:////./pipe/dockerDesktopLinuxEngine'].includes(d(['context','inspect',t.context,'--format','{{.Endpoints.docker.Host}}'])));
    assert.equal(d(['info','--format','{{.ID}}']),t.engine);
  };
  const name=`pay-medusa-${t.nonce}`;
  engine();
  const list=()=>d(['ps','--all','--no-trunc','--filter',`name=^/${name}$`,'--format','{{.ID}}']).split(/\s+/).filter(Boolean);
  const ids=list();assert.ok(ids.length<=1,'Ambiguous recovery target');
  if(ids.length) {
    const id=ids[0];assert.match(id,/^[a-f0-9]{64}$/);
    const image=JSON.parse(d(['image','inspect','mvdw-a2-dependencies:local','--format','{{json .}}']));
    assert.match(image.Id,/^sha256:[a-f0-9]{64}$/);assert.equal(image.Os,'linux');
    verify(JSON.parse(d(['inspect','--format','{{json .}}',id])),t,image.Id,id);
    engine();d(['rm','--force',id]);
    assert.equal(d(['ps','--all','--no-trunc','--filter',`id=${id}`,'--format','{{.ID}}']),'');
  }
  assert.deepEqual(list(),[]);
  console.log('Disposable Medusa removal verified.');
}
module.exports={cleanup};
if(require.main===module) {
  try {cleanup(JSON.parse(require('node:fs').readFileSync(0,'utf8')));}
  catch {console.error('MEDUSA_RECOVERY_REFUSED: identity/access/removal not verified; no other resource touched.');process.exitCode=1;}
}
