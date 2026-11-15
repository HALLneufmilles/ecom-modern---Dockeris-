'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const script = path.join(__dirname, 'engine-preflight.ps1');
function runWithEnv(env, ...args) {
  return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], { encoding: 'utf8', env });
}
function run(...args) { return runWithEnv(process.env, ...args); }
test('active mode fails before invoking Docker', () => {
  const result = run('-Context', 'default', '-Active');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /mode actif en cours de developpement/);
});
test('ambiguous context name is rejected', () => {
  const result = run('-Context', 'invalid context');
  assert.notEqual(result.status, 0);
});
test('read-only inspection reports the engine identity and refuses a missing identity', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pay-engine-mock-'));
  try {
    fs.writeFileSync(path.join(dir, 'docker.cmd'), [
      '@echo off',
      'if "%1"=="context" (echo npipe:////./pipe/docker_engine& exit /b 0)',
      'if "%3"=="info" if "%5"=="{{.OSType}}" (echo linux& exit /b 0)',
      'if "%3"=="info" if "%5"=="{{.ID}}" (if not defined MOCK_EMPTY_ENGINE echo mock-engine-id& exit /b 0)',
      'if "%3"=="network" (echo mock-network& exit /b 0)',
      'if "%3"=="image" (echo mock-image& exit /b 0)',
      'exit /b 1',
    ].join('\r\n'));
    const env = { ...process.env, PATH: dir + path.delimiter + process.env.PATH };
    for (const name of ['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH', 'MOCK_EMPTY_ENGINE']) delete env[name];
    const result = runWithEnv(env, '-Context', 'default');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /mock-engine-id/);
    assert.match(result.stdout, /equivalence avec un autre contexte/);
    const missing = runWithEnv({ ...env, MOCK_EMPTY_ENGINE: '1' }, '-Context', 'default');
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /Identite du moteur Docker impossible/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('active draft refuses a wrong context, endpoint or engine before creation using a Docker double', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pay-active-mock-'));
  try {
    const source = fs.readFileSync(path.join(__dirname, 'engine-active.ps1'), 'utf8');
    const guard = "throw 'BLOQUE : runner actif en cours de developpement ; protections non validees.'";
    assert.equal(source.split(guard).length, 2, 'the development lock must remain present');
    const draft = path.join(dir, 'engine-active.ps1');
    // Exercise the actual draft body while retaining its production lock in the repository.
    fs.writeFileSync(draft, source.replace(guard, ''));
    fs.writeFileSync(path.join(dir, 'docker.cmd'), [
      '@echo off',
      'echo %*>>"%MOCK_DOCKER_LOG%"',
      'if "%1"=="context" (if "%3"=="wrong" exit /b 1& echo npipe:////./pipe/docker_engine& exit /b 0)',
      'if "%3"=="info" if "%5"=="{{.ID}}" (echo engine-id& exit /b 0)',
      'if "%3"=="info" if "%5"=="{{.OSType}}" (echo linux& exit /b 0)',
      'exit /b 1',
    ].join('\r\n'));
    const log = path.join(dir, 'calls.log');
    const env = { ...process.env, PATH: dir + path.delimiter + process.env.PATH, MOCK_DOCKER_LOG: log };
    for (const name of ['DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_TLS_VERIFY', 'DOCKER_CERT_PATH']) delete env[name];
    const cases = [
      ['wrong', 'npipe:////./pipe/docker_engine', 'engine-id'],
      ['default', 'npipe:////./pipe/wrong', 'engine-id'],
      ['default', 'npipe:////./pipe/docker_engine', 'wrong-engine'],
    ];
    for (const [context, endpoint, engine] of cases) {
      fs.writeFileSync(log, '');
      const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', draft,
        '-Context', context, '-ExpectedEndpoint', endpoint, '-ExpectedEngineId', engine], { encoding: 'utf8', env });
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /Test actif ou nettoyage echoue/);
      assert.doesNotMatch(fs.readFileSync(log, 'utf8'), /\b(?:create|start|rm)\b/i);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
