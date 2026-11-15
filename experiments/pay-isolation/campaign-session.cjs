'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const root = String.raw`C:\ProgramData\MvdwLab\baseline`;
const lab = 'experiments/pay-isolation/';
const src = 'medusa/apps/backend/src/';
// Only inputs whose bytes the trusted worker sends into the disposable runtime.
const files = [
  ...['pay01-compensation.cjs', 'pay01-workflow.cjs', 'pay01-event-handler.cjs',
    'pay01-signed-webhook.cjs', 'pay02-native.cjs', 'pay01-operational.cjs'].map(name => lab + name),
  ...['modules/stripe-reconciliation/refund-recovery.ts', 'modules/stripe-reconciliation/cart-compensation.ts',
    'modules/stripe-reconciliation/cart-lock.ts', 'modules/stripe-reconciliation/complete-cart.ts',
    'utils/cart-inventory-availability.ts', 'workflows/hooks/validate-complete-cart-inventory.ts',
    'api/hooks/stripe-checkout/route.ts', 'modules/stripe-checkout/service.ts',
    ...['checkout-protection','checkout-confirmation','protected-checkout','checkout-entry-guards','checkout-recovery',
      'correlate-session','classify-session','medusa-reader','stripe-reader'].map(name=>'modules/stripe-reconciliation/'+name+'.ts')].map(name => src + name),
];
const maxFile = 128 * 1024;
const maxRequest = 2 * 1024 * 1024;

function decode(body) {
  const values = JSON.parse(body);
  if (!Array.isArray(values) || values.length !== files.length) throw Error('Invalid input count');
  return values.map(value => {
    if (typeof value !== 'string' || value.length > Math.ceil(maxFile / 3) * 4) throw Error('Invalid input');
    const bytes = Buffer.from(value, 'base64');
    if (!bytes.length || bytes.length > maxFile || bytes.toString('base64') !== value) throw Error('Invalid encoding');
    return bytes;
  });
}

function checkDirectory(directory) {
  if (!fs.lstatSync(directory).isDirectory() ||
      fs.realpathSync.native(directory).toLowerCase() !== path.resolve(directory).toLowerCase()) {
    throw Error('Redirected campaign directory');
  }
}

function overwriteInput(file, bytes) {
  checkDirectory(path.dirname(file));
  const original = fs.lstatSync(file, {bigint:true});
  if (!original.isFile() || original.nlink !== 1n) throw Error('Unsafe campaign input');
  // No create/truncate until the open handle matches the inspected file.
  const fd = fs.openSync(file, 'r+');
  try {
    const opened = fs.fstatSync(fd, {bigint:true});
    if (!opened.isFile() || opened.nlink !== 1n || original.dev !== opened.dev ||
        original.ino !== opened.ino) throw Error('Campaign input replaced');
    fs.ftruncateSync(fd, 0);
    fs.writeFileSync(fd, bytes);
  } finally { fs.closeSync(fd); }
}

function run(values) {
  // A crash or uncertain cleanup leaves the lock for operator review.
  const state = path.join(path.dirname(root), 'state');
  checkDirectory(state);
  const lock = path.join(state, 'mvdw-campaign.lock');
  fs.closeSync(fs.openSync(lock, 'wx'));
  // The installation owns every ancestor and target. Never resolve a client path.
  files.forEach((file, i) => overwriteInput(path.join(root, file), values[i]));
  const system = String.raw`C:\Windows\System32`;
  const env = { SystemRoot: 'C:\\Windows', WINDIR: 'C:\\Windows',
    PATH: [system, 'C:\\Program Files\\nodejs', 'C:\\Program Files\\Git\\cmd',
      'C:\\Program Files\\Docker\\Docker\\resources\\bin'].join(';'),
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: 'NUL', GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory',
    GIT_CONFIG_VALUE_0: root.replaceAll('\\','/') };
  for (const key of ['USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP','ProgramData'])
    env[key] = process.env[key];
  return new Promise((resolve, reject) => {
    const child = spawn(path.join(system, 'WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile','-NonInteractive','-File',path.join(root, lab, 'validate-medusa-isolated.ps1')],
      { cwd: root, env, windowsHide: true, stdio: ['ignore','pipe','pipe'] });
    let tail = '';
    child.stdout.on('data', chunk => { tail = (tail + chunk.toString()).slice(-65536); });
    child.stderr.resume();
    child.on('error', reject);
    child.on('close', code => {
      const lines = tail.split(/\r?\n/);
      const result = lines.filter(line => /^RESULTAT=[A-Z0-9_]+$/.test(line)).pop();
      const stage = lines.filter(line => /^MEDUSA_WORKER_(STAGE=[a-z0-9-]+|FAILED stage=[a-z0-9-]+ code=[A-Z0-9_]+)$/.test(line)).pop();
      const integrity = lines.includes('GIT_ET_SHA256_INCHANGES=True');
      const ok = code === 0 && integrity && result === 'RESULTAT=RESTAURATION_CONFORME_ET_NETTOYAGE_REUSSI';
      const retry = integrity && result === 'RESULTAT=ECHEC_VALIDATION_ET_NETTOYAGE_REUSSI';
      if (ok || retry) {
        try { fs.unlinkSync(lock); } catch (error) { reject(error); return; }
      }
      resolve({ ok, retry, result, stage, integrity });
    });
  });
}

function handler(token, execute) {
  let busy = false, stopped = false;
  return async (req, res) => {
    function end(status, message) { res.writeHead(status, {Connection:'close'}); res.end(message); }
    if (req.headers.authorization === 'Bearer ' + token && req.method === 'HEAD' && req.url === '/medusa')
      return end(204, '');
    if (req.headers.authorization !== 'Bearer ' + token || req.method !== 'POST' || req.url !== '/medusa')
      return end(403, 'Denied');
    if (busy || stopped) return end(409, stopped ? 'Operator review required' : 'Campaign busy');
    busy = true;
    try {
      let total = 0;
      const chunks = [];
      for await (const chunk of req) {
        total += chunk.length;
        if (total > maxRequest) return end(413, 'Request too large');
        chunks.push(chunk);
      }
      let values;
      try { values = decode(Buffer.concat(chunks)); } catch { return end(400, 'Invalid payload'); }
      stopped = true;
      const report = await execute(values);
      stopped = !(report.ok || report.retry);
      end(report.ok ? 200 : 422, JSON.stringify(report));
    } catch { end(500, 'Session error'); }
    finally { busy = false; }
  };
}

async function main() {
  const [mode, session, ...extra] = process.argv.slice(2);
  if (mode === 'serve' && !session && process.platform === 'win32' &&
      __filename.toLowerCase() === path.join(root, lab, 'campaign-session.cjs').toLowerCase()) {
    const token = crypto.randomBytes(32).toString('hex');
    const server = http.createServer(handler(token, run));
    server.maxConnections = 4;
    server.requestTimeout = 15000;
    server.listen(0, '127.0.0.1', () => console.log('Session locale : ' + server.address().port + '-' + token));
  } else if (mode === 'submit' && !extra.length && /^\d{1,5}-[0-9a-f]{64}$/.test(session || '')) {
    const [port, token] = session.split('-');
    const body = JSON.stringify(files.map(file => fs.readFileSync(path.resolve(__dirname,'../..',file)).toString('base64')));
    decode(body);
    const req = http.request({hostname:'127.0.0.1', port, path:'/medusa', method:'POST',
      headers:{Authorization:'Bearer ' + token, 'Content-Length':Buffer.byteLength(body)}}, res => {
      res.pipe(process.stdout);
      if (res.statusCode !== 200) process.exitCode = 1;
    });
    req.on('error', () => { console.error('Session inaccessible ou interrompue'); process.exitCode = 1; });
    req.end(body);
  } else throw Error('Expected installed serve or submit <session>');
}
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { files, decode, handler, overwriteInput };
