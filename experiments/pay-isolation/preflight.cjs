// R6.4.3: pure diagnostics only. Never loads Medusa, Docker, .env or PostgreSQL.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function plan(nonce = crypto.randomBytes(16).toString('hex')) {
  if (!/^[a-f0-9]{32}$/.test(nonce)) throw Error('Invalid execution identity');
  return { nonce, network: `pay-net-${nonce}`, postgres: `pay-pg-${nonce}`,
    medusa: `pay-app-${nonce}`, database: `pay_test_${nonce}`, user: 'pay_test',
    password: crypto.randomBytes(32).toString('hex') };
}
function configuration(p) {
  if (!p || !/^[a-f0-9]{32}$/.test(p.nonce) || p.postgres !== `pay-pg-${p.nonce}` ||
      p.database !== `pay_test_${p.nonce}` || p.user !== 'pay_test' || !/^[a-f0-9]{64}$/.test(p.password)) throw Error('Ambiguous disposable target');
  // A data proposal, not an executable Medusa config. No inheritance or loadEnv.
  const url = `postgresql://${p.user}:${p.password}@${p.postgres}:5432/${p.database}`;
  return { env: { NODE_ENV: 'production', DATABASE_URL: url },
    projectConfig: { databaseUrl: url, databaseDriverOptions: {} }, modules: [] };
}
function verifyEnvironment(env, p) {
  const expected = configuration(p).env;
  if (!env || Object.keys(env).sort().join(',') !== Object.keys(expected).sort().join(',') ||
      Object.keys(expected).some(k => env[k] !== expected[k])) throw Error('Inherited or unexpected environment/target');
}
function verifyContainer(c, p, role, networkId) {
  const name = role === 'postgres' ? p.postgres : role === 'medusa' ? p.medusa : null;
  if (!name || !c || c.Name !== '/' + name || c.Config?.Labels?.['pay.isolation.run'] !== p.nonce ||
      c.Config?.Labels?.['pay.isolation.role'] !== role || !c.Id || c.HostConfig?.Privileged !== false ||
      !Array.isArray(c.Mounts) || c.Mounts.length !== 0 || Object.keys(c.HostConfig?.PortBindings || {}).length ||
      Object.values(c.NetworkSettings?.Ports || {}).some(Boolean)) throw Error('Unexpected container identity, privilege, port or mount');
  const networks = Object.values(c.NetworkSettings?.Networks || {});
  if (networks.length !== 1 || networks[0].NetworkID !== networkId) throw Error('Unexpected container network');
}
function verifyNetwork(n, p) {
  if (!n || !n.Id || n.Name !== p.network || n.Internal !== true || n.Labels?.['pay.isolation.run'] !== p.nonce ||
      n.Driver !== 'bridge') throw Error('Unexpected network identity');
}
function verifyEvidence(e) {
  if (!e || e.independentHostBarrier !== true || e.databaseOnly !== true || e.hostDenied !== true ||
      e.businessDenied !== true || e.internetDenied !== true || e.dependenciesLocal !== true ||
      e.allConnectionPathsChecked !== true || e.cleanupVerified !== true) throw Error('Isolation evidence incomplete or forbidden access observed');
}
function verifyAbsent(matches) {
  if (!Array.isArray(matches) || matches.length) throw Error('Existing resource or cleanup not proven');
}
function inventory(root) {
  const base = path.join(root, 'medusa', 'node_modules', '@medusajs');
  const paths = ['framework/dist/medusa-app-loader.js', 'link-modules/dist/definitions/cart-payment-collection.js',
    'link-modules/dist/definitions/order-cart.js', 'link-modules/dist/definitions/order-payment-collection.js'];
  const missing = paths.filter(p => !fs.existsSync(path.join(base, p)));
  if (missing.length) throw Error('Missing local dependencies: ' + missing.join(', '));
  return paths;
}
module.exports = { plan, configuration, verifyEnvironment, verifyContainer, verifyNetwork, verifyEvidence, verifyAbsent, inventory };
if (require.main === module) {
  try {
    const root = path.resolve(__dirname, '../..');
    const p = plan();
    verifyEnvironment(configuration(p).env, p);
    console.log('Local static files present:'); inventory(root).forEach(x => console.log('  ' + x));
    console.log('Neutral configuration proposal built in memory; no process started and no target contacted.');
    console.log('BLOCKED: independent host barrier, actual module/driver paths, network probes and cleanup remain unverified.');
    process.exitCode = 2;
  } catch (e) { console.error('REFUSED: ' + e.message); process.exitCode = 1; }
}
