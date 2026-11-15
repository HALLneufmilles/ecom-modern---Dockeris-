'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const g = require('./preflight.cjs');
const p = g.plan('a'.repeat(32));
const network = { Id: 'net-id', Name: p.network, Internal: true, Driver: 'bridge', Labels: { 'pay.isolation.run': p.nonce } };
const container = () => ({ Id: 'id', Name: '/' + p.medusa, Config: { Labels: { 'pay.isolation.run': p.nonce, 'pay.isolation.role': 'medusa' } }, HostConfig: { Privileged: false, PortBindings: {} }, Mounts: [], NetworkSettings: { Ports: {}, Networks: { isolated: { NetworkID: 'net-id' } } } });
test('whitelist and disposable target fail closed', () => {
  const env = g.configuration(p).env; g.verifyEnvironment(env, p);
  assert.throws(() => g.verifyEnvironment({ ...env, STRIPE_API_KEY: 'mock' }, p));
  assert.throws(() => g.verifyEnvironment({ ...env, DATABASE_URL: 'postgres://business/db' }, p));
  assert.throws(() => g.configuration({ ...p, postgres: 'localhost' }));
});
test('identity, mounts, ports, network and privilege are checked', () => {
  g.verifyNetwork(network, p); g.verifyContainer(container(), p, 'medusa', network.Id);
  for (const change of [c => c.Config.Labels['pay.isolation.run'] = 'wrong', c => c.Mounts.push({Type:'bind'}), c => c.HostConfig.PortBindings = {'5432/tcp':[{}]}, c => c.HostConfig.Privileged = true, c => c.NetworkSettings.Networks.extra = {NetworkID:'business'}]) {
    const c = container(); change(c); assert.throws(() => g.verifyContainer(c, p, 'medusa', network.Id));
  }
  assert.throws(() => g.verifyNetwork({ ...network, Internal: false }, p));
});
test('existing resources, cleanup and incomplete evidence refused', () => {
  g.verifyAbsent([]); assert.throws(() => g.verifyAbsent(['existing'])); assert.throws(() => g.verifyAbsent(null));
  assert.throws(() => g.verifyEvidence({ independentHostBarrier: true }));
  const evidence = Object.fromEntries(['independentHostBarrier','databaseOnly','hostDenied','businessDenied','internetDenied','dependenciesLocal','allConnectionPathsChecked','cleanupVerified'].map(k => [k, true]));
  g.verifyEvidence(evidence); evidence.hostDenied = false; assert.throws(() => g.verifyEvidence(evidence));
});
test('missing dependency is refused', () => assert.throws(() => g.inventory(pathDoesNotExist())));
function pathDoesNotExist() { return require('node:path').join(__dirname, 'nonexistent'); }
