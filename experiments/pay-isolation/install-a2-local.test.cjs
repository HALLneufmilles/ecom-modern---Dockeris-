'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const file=path.join(__dirname,'install-a2-local-runtime.cjs');
test('local installer refuses wrong target and historical drift before any mutation',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const oldUrl=process.env.DATABASE_URL,oldExit=process.exitCode;
  const messages=[];
  t.mock.method(console,'error',message=>messages.push(message));
  let connections=0,queries=[],rolesExist=false;
  const history=Array.from({length:184},(_,i)=>'Migration'+String(i).padStart(14,'0'));
  const loaded=new Module(file);
  loaded.require=name=>name==='pg'?{Client:class {
    async connect(){connections++;}
    async end(){}
    async query(sql){queries.push(sql);
      if(sql.startsWith('SELECT current_database'))return {rows:[{db:'medusa',login:'medusa'}]};
      if(sql.startsWith('SELECT name'))return {rows:rolesExist?history.map(name=>({name})):[]};
      if(sql.includes('pg_control_system'))return {rows:[{system_identifier:'1234567890123456'}]};
      if(sql.includes('FROM pg_roles WHERE rolname IN'))return {rows:[{n:1}]};
      assert.fail('No further query allowed');
    }
  }}:require(name);
  loaded._compile(fs.readFileSync(file,'utf8'),file);
  const input={nonce:'a'.repeat(32),appPassword:'b'.repeat(64),migrationPassword:'c'.repeat(64)};
  try {
    process.env.DATABASE_URL='postgresql://medusa:fiction@external.invalid/medusa';
    await loaded.exports.install(input);
    assert.equal(connections,0);assert.equal(process.exitCode,1);
    assert.match(messages.pop(),/phase=identity.*rolesCommitted=false/);
    process.env.DATABASE_URL='postgresql://medusa:fiction@postgres/medusa';
    await loaded.exports.install(input);
    assert.equal(connections,1);assert.equal(queries.length,2);
    assert.ok(queries.every(sql=>sql.startsWith('SELECT')));
    assert.match(messages.pop(),/phase=identity.*rolesCommitted=false/);
    rolesExist=true;queries=[];
    input.historyHash=require('node:crypto').createHash('sha256').update(JSON.stringify(history)).digest('hex');
    input.systemIdentifier='1234567890123456';
    await loaded.exports.install(input);
    assert.equal(queries.length,4);
    assert.ok(queries.every(sql=>sql.startsWith('SELECT')));
    assert.match(messages.pop(),/phase=identity.*rolesCommitted=false/);
    assert.ok(messages.every(message=>!message.includes('fiction')));
  } finally {
    if(oldUrl===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=oldUrl;
    process.exitCode=oldExit;
  }
});
