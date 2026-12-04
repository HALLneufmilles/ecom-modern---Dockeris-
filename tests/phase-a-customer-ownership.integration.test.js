const { test } = require("node:test");
const assert = require("node:assert/strict");
require("dotenv").config();

const base = "http://127.0.0.1:5000";
const medusaStoreBase = process.env.MVDW_PHASE_A_MEDUSA_STORE_URL || "http://127.0.0.1:9000";
const requiredEnvironment = [
  "MVDW_PHASE_A_CUSTOMER_A_TOKEN",
  "MVDW_PHASE_A_CUSTOMER_B_TOKEN",
  "MVDW_PHASE_A_CUSTOMER_A_CART_ID",
  "MVDW_PHASE_A_CUSTOMER_A_ORDER_ID",
];

const request = (path, token, { method = "GET", body } = {}) => fetch(`${base}${path}`, {
  method,
  headers: {
    Cookie: `medusa_customer_token=${token}`,
    ...(body ? { "Content-Type": "application/json" } : {}),
  },
  body: body ? JSON.stringify(body) : undefined,
  signal: AbortSignal.timeout(15000),
});

const medusaStoreRequest = (path, publishableApiKey, token) => fetch(`${medusaStoreBase}${path}`, {
  headers: {
    "x-publishable-api-key": publishableApiKey,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  signal: AbortSignal.timeout(15000),
});

const validAddress = {
  last_name: "Ownership",
  first_name: "Probe",
  address: "10 rue du Test",
  street: "Rue du Test",
  city: "La Rochelle",
  state: "Charente-Maritime",
  pincode: "17000",
  landmark: "",
  country: "fr",
};

test("Phase A - sensitive checkout POST probes (explicit opt-in only)", async (t) => {
  if (process.env.MVDW_PHASE_A_ALLOW_SENSITIVE_POSTS !== "yes") {
    t.skip("Sensitive POST probes require explicit authorization; not authorized for SEC-01");
    return;
  }
  const missing = requiredEnvironment.filter((name) => !process.env[name]);
  if (missing.length) {
    t.skip(`Requires isolated existing fixtures: ${missing.join(", ")}`);
    return;
  }

  const customerA = process.env.MVDW_PHASE_A_CUSTOMER_A_TOKEN;
  const customerB = process.env.MVDW_PHASE_A_CUSTOMER_B_TOKEN;
  const cartId = process.env.MVDW_PHASE_A_CUSTOMER_A_CART_ID;
  const orderId = process.env.MVDW_PHASE_A_CUSTOMER_A_ORDER_ID;

  // Customer A proves that the supplied fixture is usable. All following
  // probes use Customer B and must fail before any Cart mutation is reached.
  assert.equal((await request(`/medusa-checkout/${encodeURIComponent(cartId)}`, customerA)).status, 200);

  assert.equal((await request(`/medusa-checkout/${encodeURIComponent(cartId)}/shipping`, customerB, {
    method: "POST",
    body: { address: validAddress, shippingOptionId: "so_ownership_probe" },
  })).status, 404);
  assert.equal((await request(`/medusa-checkout/${encodeURIComponent(cartId)}/stripe-checkout`, customerB, {
    method: "POST",
    body: { address: validAddress, shippingOptionId: "so_ownership_probe" },
  })).status, 404);
  assert.equal((await request(`/medusa-checkout/${encodeURIComponent(cartId)}/complete`, customerB, {
    method: "POST",
  })).status, 404);
});

test("Phase A - checkout, Stripe status and Order reads", async (t) => {
  const missing = requiredEnvironment.filter((name) => !process.env[name]);
  if (missing.length) {
    t.skip(`Requires isolated existing fixtures: ${missing.join(", ")}`);
    return;
  }
  const customerA = process.env.MVDW_PHASE_A_CUSTOMER_A_TOKEN;
  const customerB = process.env.MVDW_PHASE_A_CUSTOMER_B_TOKEN;
  const cartId = encodeURIComponent(process.env.MVDW_PHASE_A_CUSTOMER_A_CART_ID);
  const orderId = encodeURIComponent(process.env.MVDW_PHASE_A_CUSTOMER_A_ORDER_ID);
  assert.equal((await request(`/medusa-checkout/${cartId}`, customerA)).status, 200);
  assert.equal((await request(`/medusa-checkout/${cartId}`, customerB)).status, 404);
  assert.equal((await request(`/stripe-checkout/status?cart_id=${cartId}&session_id=cs_ownership_probe`, customerB)).status, 404);
  assert.equal((await request(`/medusa-orders/${orderId}`, customerB)).status, 404);
});

test("Phase A - Medusa Store refuses direct Order access without the owning Customer", async (t) => {
  const required = [...requiredEnvironment, "MEDUSA_PUBLISHABLE_API_KEY"];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    t.skip(`Requires isolated fixtures and a Store key: ${missing.join(", ")}`);
    return;
  }

  const customerA = process.env.MVDW_PHASE_A_CUSTOMER_A_TOKEN;
  const customerB = process.env.MVDW_PHASE_A_CUSTOMER_B_TOKEN;
  const orderId = process.env.MVDW_PHASE_A_CUSTOMER_A_ORDER_ID;
  const publishableApiKey = process.env.MEDUSA_PUBLISHABLE_API_KEY;
  const path = `/store/orders/${encodeURIComponent(orderId)}`;

  assert.equal((await medusaStoreRequest(path, publishableApiKey, customerA)).status, 200);
  assert.equal((await medusaStoreRequest(path, publishableApiKey, customerB)).status, 404);
  assert.equal((await medusaStoreRequest(path, publishableApiKey)).status, 404);
});

async function cartMatrix(t, mutate) {
  const required = [
    "MVDW_PHASE_A_CUSTOMER_A_TOKEN", "MVDW_PHASE_A_CUSTOMER_B_TOKEN",
    "MVDW_PHASE_A_CUSTOMER_A_CART_ID", "MVDW_PHASE_A_CUSTOMER_B_CART_ID",
    "MVDW_PHASE_A_GUEST_CART_ID", "MVDW_PHASE_A_GUEST_CART_COOKIE",
  ];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    t.skip(`Requires isolated cart fixtures: ${missing.join(", ")}`);
    return;
  }
  const actors = [
    { name: "Customer A", id: process.env.MVDW_PHASE_A_CUSTOMER_A_CART_ID, cookie: `medusa_customer_token=${process.env.MVDW_PHASE_A_CUSTOMER_A_TOKEN}` },
    { name: "Customer B", id: process.env.MVDW_PHASE_A_CUSTOMER_B_CART_ID, cookie: `medusa_customer_token=${process.env.MVDW_PHASE_A_CUSTOMER_B_TOKEN}` },
    { name: "guest", id: process.env.MVDW_PHASE_A_GUEST_CART_ID, cookie: process.env.MVDW_PHASE_A_GUEST_CART_COOKIE },
  ];
  assert.match(actors[2].cookie, /^mvdw_guest_cart_proof=[^;]+$/);
  assert.equal(new Set(actors.map(({ id }) => id)).size, 3);
  const cartRequest = (path, cookie, options = {}) => fetch(`${base}${path}`, {
    method: options.method || "GET",
    headers: { Cookie: cookie, ...(options.body ? { "Content-Type": "application/json" } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const readOwnedCart = async (actor) => {
    const response = await cartRequest(`/medusa-cart/${encodeURIComponent(actor.id)}`, actor.cookie);
    assert.equal(response.status, 200, `${actor.name} must access its own cart`);
    const { cart } = await response.json();
    assert.equal(cart.id, actor.id);
    assert.ok(cart.items.length, `${actor.name} cart requires an item`);
    return {
      id: cart.id, customer_id: cart.customer_id || null,
      items: cart.items.map(({ id, variant_id, quantity }) => ({ id, variant_id, quantity })),
    };
  };
  const before = await Promise.all(actors.map(readOwnedCart));
  assert.ok(before[0].customer_id);
  assert.ok(before[1].customer_id);
  assert.notEqual(before[0].customer_id, before[1].customer_id);
  assert.equal(before[2].customer_id, null);

  for (let owner = 0; owner < actors.length; owner++) {
    const path = `/medusa-cart/${encodeURIComponent(actors[owner].id)}`;
    for (let visitor = 0; visitor < actors.length; visitor++) {
      if (visitor === owner) continue;
      assert.equal((await cartRequest(path, actors[visitor].cookie)).status, 404,
        `${actors[visitor].name} cannot read ${actors[owner].name} cart`);
      if (mutate) assert.equal((await cartRequest(`${path}/items/${encodeURIComponent(before[owner].items[0].id)}`, actors[visitor].cookie, {
        method: "PATCH", body: { quantity: before[owner].items[0].quantity + 1 },
      })).status, 404, `${actors[visitor].name} cannot update ${actors[owner].name} cart`);
    }
  }
  assert.deepEqual(await Promise.all(actors.map(readOwnedCart)), before);
}

test("Phase A - cart cross-owner reads", (t) => cartMatrix(t, false));
test("Phase A - cart cross-owner mutations", (t) => cartMatrix(t, true));
