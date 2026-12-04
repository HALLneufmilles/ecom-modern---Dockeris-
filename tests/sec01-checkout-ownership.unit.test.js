'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const ts = require('../medusa/node_modules/typescript');
const source = readFileSync('server.js', 'utf8');
const ast = ts.createSourceFile('server.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
function handler(path) {
  for (const statement of ast.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) continue;
    const call = statement.expression;
    if (call.expression.getText(ast) === 'app.post' && call.arguments[0]?.text === path) return call.arguments[1].getText(ast);
  }
  assert.fail('route introuvable');
}
function variable(name) {
  for (const statement of ast.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.getText(ast) === name) return declaration.initializer.getText(ast);
    }
  }
  assert.fail('garde introuvable');
}
function response() { return { statusCode: 200, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } }; }

test('Checkout refuse les POST avant effet lorsque la garde refuse le panier', async () => {
  for (const route of ['reset', 'shipping', 'stripe-checkout', 'prepare']) {
    let guards = 0;
    const sandbox = {
      normalizeCheckoutAddress: value => value, isValidCheckoutAddress: () => true,
      requireCheckoutContext: async () => { guards++; throw Object.assign(new Error('cart_not_found'), { status: 404 }); },
      sendCheckoutError: (res, error) => res.status(error.status).json({ error: error.message }),
      console: { error() {} },
    };
    const run = vm.runInNewContext(`(${handler(`/medusa-checkout/:cartId/${route}`)})`, sandbox);
    const res = response();
    await run({ params: { cartId: 'cart_fixture' }, body: { address: {}, shippingOptionId: 'fixture' } }, res);
    assert.equal(guards, 1, route);
    assert.equal(res.statusCode, 404, route);
  }
});

test('La garde Checkout refuse un Customer différent du propriétaire', async () => {
  const guard = vm.runInNewContext(`(${variable('requireCheckoutContext')})`, {
    requireCartAccess: async () => ({ token: 'fixture', cart: { items: [{}], customer_id: 'owner' } }),
    resolveCartCustomer: async () => ({ customer: { id: 'other' } }),
  });
  await assert.rejects(guard({}, {}, 'fixture'), error => error.status === 404 && error.message === 'cart_not_found');
});

test('Complete refuse un panier appartenant à un autre Customer avant toute finalisation', async () => {
  let finalizations = 0;
  const sandbox = {
    getMedusaCustomerToken: () => 'fixture-token',
    retrieveMedusaCart: async () => ({ id: 'fixture-cart', customer_id: 'owner' }),
    retrieveMedusaCustomer: async () => ({ id: 'other' }),
    fetchMedusaStore: async () => { finalizations++; throw Error('unexpected'); },
    sendCheckoutError: (res, error) => res.status(error.status || 502).json({ error: 'failure' }),
    console: { error() {} },
  };
  const run = vm.runInNewContext(`(${handler('/medusa-checkout/:cartId/complete')})`, sandbox);
  const res = response();
  await run({ params: { cartId: 'fixture-cart' } }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(finalizations, 0);
});
