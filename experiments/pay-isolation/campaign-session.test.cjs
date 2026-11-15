'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable } = require('node:stream');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { files, decode, handler, overwriteInput } = require('./campaign-session.cjs');

test('input writes preserve identity and refuse missing, hard-linked or redirected targets', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvdw-input-'));
  const file = path.join(dir, 'slot');
  t.after(() => {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    fs.rmdirSync(dir);
  });
  assert.throws(() => overwriteInput(file, 'never created'));
  fs.writeFileSync(file, 'original');
  const ino = fs.statSync(file, {bigint:true}).ino;
  overwriteInput(file, 'ok');
  assert.equal(fs.statSync(file, {bigint:true}).ino, ino);
  // The Windows sandbox forbids link creation; simulate the metadata returned by NTFS.
  const lstat = fs.lstatSync;
  const linked = lstat(file, {bigint:true});
  linked.nlink = 2n;
  const stub = t.mock.method(fs, 'lstatSync', (p, options) => p === file ? linked : lstat(p, options));
  assert.throws(() => overwriteInput(file, 'bad'), /Unsafe campaign input/);
  stub.mock.restore();
  t.mock.method(fs.realpathSync, 'native', () => path.join(dir, 'elsewhere'));
  assert.throws(() => overwriteInput(file, 'bad'), /Redirected/);
  assert.equal(fs.readFileSync(file,'utf8'), 'ok');
});

const payload = JSON.stringify(files.map(() => Buffer.from('example').toString('base64')));
function send(handle, body = payload, overrides = {}) {
  const req = Object.assign(Readable.from([Buffer.from(body)]),
    {method:'POST', url:'/medusa', headers:{authorization:'Bearer test'}}, overrides);
  const res = {writeHead(code) { this.code = code; }, end(text) { this.text = text; }};
  return handle(req, res).then(() => res);
}

test('fixed slots accept bytes and reject commands, paths, missing or oversized inputs', () => {
  assert.equal(decode(payload).length, files.length);
  for (const value of [{path:'../schema-copy.cjs'}, [], [...JSON.parse(payload),'extra'],
    JSON.parse(payload).fill('../'), JSON.parse(payload).fill('a'.repeat(180000))])
    assert.throws(() => decode(JSON.stringify(value)));
});

test('invalid requests cannot invoke the campaign', async () => {
  let calls = 0;
  const handle = handler('test', () => { calls++; });
  for (const override of [{headers:{}},{method:'GET'},{url:'/medusa?target=main'}])
    assert.equal((await send(handle, payload, override)).code, 403);
  assert.equal((await send(handle, '{}')).code, 400);
  assert.equal((await send(handle, 'x'.repeat(2 * 1024 * 1024 + 1))).code, 413);
  assert.equal(calls, 0);
});

test('one campaign at a time and uncertain cleanup locks the session', async () => {
  let finish, started;
  const ready = new Promise(resolve => { started = resolve; });
  const handle = handler('test', () => new Promise(resolve => { finish = resolve; started(); }));
  const running = send(handle);
  await ready;
  assert.equal((await send(handle)).code, 409);
  finish({ok:false, retry:false});
  assert.equal((await running).code, 422);
  assert.equal((await send(handle)).code, 409);
});

test('a cleaned-up failure permits a corrected submission', async () => {
  let calls = 0;
  const handle = handler('test', async () => (++calls === 1 ? {ok:false,retry:true} : {ok:true}));
  assert.equal((await send(handle)).code, 422);
  assert.equal((await send(handle)).code, 200);
});
