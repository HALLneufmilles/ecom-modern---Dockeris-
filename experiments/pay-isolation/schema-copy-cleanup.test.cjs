'use strict';
// Targeted tests for the actual restore cleanup path, using a simulated Docker CLI.
// This file does not contact Docker Engine or PostgreSQL.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { main, sha } = require('./schema-copy.cjs');

const engine = 'isolated-test-engine';
const containerId = 'b'.repeat(64);
const imageId = `sha256:${'a'.repeat(64)}`;
const artifact = '11111111-1111-4111-8111-111111111111';
const review = Buffer.from('-- reviewed SQL placeholder\n');
const archive = Buffer.from('PGDMPtest-placeholder');
const toc = '1; 0 0 TABLE public example medusa\n';

function fixture(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'schema-copy-cleanup-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const dir = path.join(folder, artifact);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'schema.dump'), archive);
  fs.writeFileSync(path.join(dir, 'review.sql'), review);
  fs.writeFileSync(path.join(dir, 'toc.txt'), toc);
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({
    engine, major: 15, image: 'postgres:15-alpine', imageId,
    archiveSha: sha(archive), sqlSha: sha(review)
  }));
  return folder;
}

function simulatedDocker({ wrongLabel = false, wrongMount = false, wrongNetwork = false, wrongName = false, wrongImage = false, publishedPort = false, rmFails = false, createFails = false, wrongId = false, missingHostConfig = false, stillVisible = false } = {}) {
  const calls = [];
  let name = null;
  let label = null;
  let removed = false;
  const reply = (s, status = 0) => ({ status, stdout: Buffer.from(s || '') });
  function run(program, args) {
    assert.equal(program, 'docker');
    calls.push(args);
    if (args[0] === 'context' && args[1] === 'inspect') return reply('npipe:////./pipe/docker_engine');
    assert.deepEqual(args.slice(0, 2), ['--context', 'default']);
    const c = args.slice(2);
    if (c[0] === 'info') {
      return reply(c.includes('{{.ID}}') ? engine : 'linux');
    }
    if (c[0] === 'image' && c[1] === 'inspect') {
      return reply(JSON.stringify({ Id: imageId, Os: 'linux', Config: { Volumes: { '/var/lib/postgresql/data': {} } } }));
    }
    if (c[0] === 'create') {
      name = c[c.indexOf('--name') + 1];
      label = c[c.indexOf('--label') + 1];
      assert.ok(c.includes('--network=none'));
      assert.ok(c.includes('--tmpfs'));
      assert.ok(c.includes('--pull=never'));
      return reply(containerId, createFails ? 1 : 0);
    }
    if (c[0] === 'start') return reply('', 1); // Fail before start to exercise the finally cleanup path.
    if (c[0] === 'inspect') {
      if (removed) return reply('', 1);
      return reply(JSON.stringify({
        Id: wrongId ? 'c'.repeat(64) : containerId, Name: wrongName ? "/unexpected-container" : `/${name}`, Image: wrongImage ? "sha256:unexpected" : imageId,
        Config: {
          Image: imageId,
          Labels: { 'mvdw.schema.test': wrongLabel ? 'wrong-owner' : label.split('=')[1] }
        },
        HostConfig: missingHostConfig ? undefined : {
          NetworkMode: wrongNetwork ? 'bridge' : 'none', Privileged: false, PortBindings: publishedPort ? { '5432/tcp': [{ HostPort: '5432' }] } : {}
        },
        State: { Running: false },
        Mounts: wrongMount ? [{ Type: 'volume', Destination: '/var/lib/postgresql/data', Name: 'unknown-volume' }] : []
      }));
    }
    if (c[0] === 'rm') {
      if (rmFails) return reply('', 1);
      removed = true;
      return reply('');
    }
    if (c[0] === 'ps' && c.includes('--all')) return reply(removed && !stillVisible ? '' : containerId);
    throw new Error(`Unexpected Docker CLI command in mock: ${c[0]}`);
  }
  return { run, calls, get removed() { return removed; } };
}

function invoke(folder, mock) {
  return main([
    'restore', '--context', 'default', '--engine', engine,
    '--artifact', artifact, '--approved-archive', sha(archive),
    '--approved-sql', sha(review), '--confirm-target', 'CREATE-NEW-DISPOSABLE-ONLY'
  ], mock.run, { PATH: '/usr/bin' }, folder);
}

test('start failure: clean up only created container, with --volumes, and verify disappearance', t => {
  const mock = simulatedDocker();
  assert.throws(() => invoke(fixture(t), mock), /Docker operation failed or timed out/);
  const removals = mock.calls.filter(c => c.includes('rm'));
  assert.equal(removals.length, 1);
  assert.deepEqual(removals[0].slice(-4), ['rm', '--force', '--volumes', containerId]);
  assert.equal(mock.removed, true);
  assert.equal(mock.calls.filter(c => c.includes('ps') && c.includes('--all')).length, 1);
});

test('unexpected container label: refuse removal', t => {
  const mock = simulatedDocker({ wrongLabel: true });
  assert.throws(() => invoke(fixture(t), mock), /Cleanup refused/);
  assert.equal(mock.calls.some(c => c.includes('rm')), false);
});

test('unexpected persistent volume: refuse removal', t => {
  const mock = simulatedDocker({ wrongMount: true });
  assert.throws(() => invoke(fixture(t), mock), /Cleanup refused/);
  assert.equal(mock.calls.some(c => c.includes('rm')), false);
});

test('unexpected network: refuse removal', t => {
  const mock = simulatedDocker({ wrongNetwork: true });
  assert.throws(() => invoke(fixture(t), mock), /Cleanup refused/);
  assert.equal(mock.calls.some(c => c.includes('rm')), false);
});

test('Docker removal failure: never claim cleanup succeeded', t => {
  const mock = simulatedDocker({ rmFails: true });
  assert.throws(() => invoke(fixture(t), mock), /Docker operation failed or timed out/);
  assert.equal(mock.removed, false);
  assert.equal(mock.calls.filter(c => c.includes('rm')).length, 1);
});

test('unexpected container name: refuse removal', t => {
  const mock = simulatedDocker({ wrongName: true });
  assert.throws(() => invoke(fixture(t), mock), /Cleanup refused/);
  assert.equal(mock.calls.some(c => c.includes('rm')), false);
});

test('unexpected image identity: refuse removal', t => {
  const mock = simulatedDocker({ wrongImage: true });
  assert.throws(() => invoke(fixture(t), mock), /Cleanup refused/);
  assert.equal(mock.calls.some(c => c.includes('rm')), false);
});

test('unexpected published port: refuse removal', t => {
  const mock = simulatedDocker({ publishedPort: true });
  assert.throws(() => invoke(fixture(t), mock), /Cleanup refused/);
  assert.equal(mock.calls.some(c => c.includes('rm')), false);
});

test('creation failure never uses a name or unconfirmed ID for cleanup', t => {
  const mock = simulatedDocker({ createFails: true });
  assert.throws(() => invoke(fixture(t), mock), /Creation not confirmed; cleanup non validated/);
  assert.equal(mock.calls.some(c => ['start','inspect','rm','ps'].includes(c[2])), false);
});

test('wrong full container ID refuses cleanup', t => {
  const mock = simulatedDocker({ wrongId: true });
  assert.throws(() => invoke(fixture(t), mock), /Cleanup refused/);
  assert.equal(mock.calls.some(c => c.includes('rm')), false);
});

test('missing security metadata refuses cleanup without a TypeError', t => {
  const mock = simulatedDocker({ missingHostConfig: true });
  assert.throws(() => invoke(fixture(t), mock), /Cleanup refused/);
  assert.equal(mock.calls.some(c => c.includes('rm')), false);
});

test('successful rm without disappearance evidence is not successful cleanup', t => {
  const mock = simulatedDocker({ stillVisible: true });
  assert.throws(() => invoke(fixture(t), mock), /Container disappearance not confirmed/);
  assert.equal(mock.calls.filter(c => c.includes('rm')).length, 1);
});
