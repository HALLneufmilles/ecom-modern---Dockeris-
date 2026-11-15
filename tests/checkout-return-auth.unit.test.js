const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const ts = createRequire(path.resolve(__dirname, "../medusa/package.json"))("typescript");
const source = fs.readFileSync(path.resolve(__dirname, "../server.js"), "utf8");
const ast = ts.createSourceFile("server.js", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const cookieNames = new Set(["MEDUSA_AUTH_COOKIE", "readCookie", "getMedusaCustomerToken", "sendCheckoutError"]);
const declarations = [];
let handler;
let checkoutUrlHelper;
for (const statement of ast.statements) {
  if (ts.isVariableStatement(statement)) {
    for (const declaration of statement.declarationList.declarations) {
      if (declaration.name.getText(ast) === "stripeCheckoutUrl") checkoutUrlHelper = declaration.initializer.getText(ast);
      if (cookieNames.has(declaration.name.getText(ast))) declarations.push("const " + declaration.getText(ast) + ";");
    }
  }
  if (ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression)) {
    const call = statement.expression;
    if (call.expression.getText(ast) === "app.get" && call.arguments[0]?.text === "/stripe-checkout/status") handler = call.arguments[1].getText(ast);
  }
}
assert.ok(handler);
assert.ok(checkoutUrlHelper);

test("Checkout preserves the local authenticated host without allowing arbitrary return origins", () => {
  const pathname = "/stripe-checkout/return?session_id={CHECKOUT_SESSION_ID}&cart_id=cart_fiction";
  for (const scenario of [
    { host: "localhost:5000", expected: "http://localhost:5000" },
    { host: "127.0.0.1:5000", expected: "http://127.0.0.1:5000" },
    { host: "127.0.0.1:5000", configured: "http://localhost:5000", expected: "http://127.0.0.1:5000" },
    { host: "evil.example:5000", expected: "http://127.0.0.1:5000" },
    { host: "localhost:5001", expected: "http://127.0.0.1:5000" },
    { host: "localhost:5000@evil.example", expected: "http://127.0.0.1:5000" },
    { host: "localhost:5000", protocol: "https", expected: "http://127.0.0.1:5000" },
    { host: "localhost:5000", mode: "production", expected: "http://127.0.0.1:5000" },
    { host: "localhost:5000", configured: "https://shop.example", expected: "https://shop.example" },
  ]) {
    const env = { NODE_ENV: scenario.mode || "development" };
    if (scenario.configured) env.STOREFRONT_URL = scenario.configured;
    const build = vm.runInNewContext("(" + checkoutUrlHelper + ")", { URL, process: { env } });
    const req = { protocol: scenario.protocol || "http", get: name => { assert.equal(name, "host"); return scenario.host; } };
    const result = new URL(build(pathname, req));
    assert.equal(result.origin, scenario.expected, JSON.stringify(scenario));
    assert.equal(result.searchParams.get("session_id"), "{CHECKOUT_SESSION_ID}");
    assert.equal(result.searchParams.get("cart_id"), "cart_fiction");
    assert.equal(new URL(build("/checkout?payment_cancelled=true", req)).origin, scenario.expected);
  }
});

test("return authentication diagnostics distinguish failures without changing responses or exposing credentials", async (t) => {
  t.mock.method(require("node:net").Socket.prototype, "connect", () => assert.fail("Network forbidden"));
  for (const scenario of ["missing_cookie", "malformed_cookie", "order_lookup", "customer_lookup", "customer_update", "cart_access", "pending", "complete", "upstream_unavailable"]) {
    const traces = [], calls = [];
    const unauthorized = () => { throw Object.assign(Error("fictional upstream failure"), { status: 401 }); };
    const context = {
      console: { warn: (line) => traces.push(JSON.parse(line.slice("A2_CHECKOUT_RETURN_AUTH=".length))), error() {} },
      findCustomerOrderByCart: async () => {
        calls.push("order_lookup");
        if (scenario === "order_lookup") unauthorized();
        if (scenario === "upstream_unavailable") throw Object.assign(Error("fixture"), { status: 503 });
        return ["customer_lookup", "customer_update", "complete"].includes(scenario) ? { id: "order_fiction" } : null;
      },
      retrieveMedusaCustomer: async () => {
        if (scenario === "customer_lookup") unauthorized();
        return { metadata: { active_cart_id: "cart_fiction" } };
      },
      updateMedusaCustomer: async () => { if (scenario === "customer_update") unauthorized(); },
      requireCheckoutContext: async () => {
        if (scenario === "cart_access") unauthorized();
        return { cart: { id: "cart_fiction" } };
      },
    };
    const route = vm.runInNewContext(declarations.join("\n") + "\n(" + handler + ")", context);
    const cookie = scenario === "missing_cookie" ? "" : scenario === "malformed_cookie" ? "medusa_customer_token=%ZZ" : "medusa_customer_token=fictional-secret-token";
    const req = { hostname: "127.0.0.1", headers: { cookie }, query: { cart_id: "cart_fiction", session_id: "cs_fiction" } };
    const res = { statusCode: 200, body: null, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; return this; } };
    await route(req, res);
    if (["pending", "complete", "upstream_unavailable"].includes(scenario)) {
      assert.equal(traces.length, 0, scenario);
      assert.equal(res.statusCode, scenario === "upstream_unavailable" ? 502 : 200);
      if (scenario !== "upstream_unavailable") assert.equal(res.body.status, scenario);
    } else {
      assert.equal(res.statusCode, 401, scenario);
      assert.equal(traces.length, 1);
      const local = ["missing_cookie", "malformed_cookie"].includes(scenario);
      assert.equal(traces[0].stage, local ? "cookie_read" : scenario);
      assert.equal(traces[0].reason, local ? "cookie_unavailable" : "medusa_unauthorized");
      assert.equal(traces[0].token_present, !local);
      assert.equal(traces[0].host, "127.0.0.1");
      if (local) assert.equal(calls.length, 0);
      assert.equal(res.body.error, local ? "authentication_required" : "checkout_status_unavailable");
      assert.ok(!JSON.stringify(traces).includes("fictional-secret-token"));
      assert.ok(!JSON.stringify(traces).includes("cart_fiction"));
    }
  }
});
