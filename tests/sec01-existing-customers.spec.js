const { test, expect, request } = require('@playwright/test');
require('dotenv').config({ path: '.env.local' });
require('dotenv').config();

test.use({ trace: 'off', screenshot: 'off', video: 'off' });
const bff = 'http://127.0.0.1:5000';
const store = 'http://127.0.0.1:9000';

// Never allow HTTP client errors or assertion diffs to print URLs, headers or fixture IDs.
function safeTest(name, run) {
  test(name, async () => {
    try { await run(); } catch (error) {
      const safeMessages = [
        'Prérequis manquants', 'Authentification A impossible', 'Authentification B impossible',
        'Session A indisponible', 'Session B indisponible', 'Panier A absent', 'Panier B absent',
        'Paniers et propriétaires distincts requis', 'Panier propriétaire A invalide',
        'Panier propriétaire B invalide', 'Aucune commande A existante',
      ];
      const message = safeMessages.find(prefix => String(error.message).startsWith(prefix));
      throw new Error(message ? `${message} ; scénario non exécuté.` : 'Contrôle SEC-01 échoué ou service indisponible ; aucun détail de requête affiché.');
    }
  });
}

async function setup({ carts = true } = {}) {
  const required = ['SEC01_EMAIL_A', 'SEC01_PASSWORD_A', 'SEC01_EMAIL_B', 'SEC01_PASSWORD_B', 'MEDUSA_PUBLISHABLE_API_KEY'];
  if (required.some(name => !process.env[name])) throw new Error('Prérequis manquants : identifiants A/B ou clé publique Medusa. Scénario non exécuté.');
  const contexts = [];
  try {
    const key = process.env.MEDUSA_PUBLISHABLE_API_KEY;
    async function actor(suffix) {
      const auth = await request.newContext({ extraHTTPHeaders: { 'x-publishable-api-key': key } });
      contexts.push(auth);
      const login = await auth.post(`${store}/auth/customer/emailpass`, { data: {
        email: process.env[`SEC01_EMAIL_${suffix}`], password: process.env[`SEC01_PASSWORD_${suffix}`],
      } });
      if (login.status() !== 200) throw new Error(`Authentification ${suffix} impossible ; scénario non exécuté.`);
      const token = (await login.json()).token;
      if (!token) throw new Error(`Session ${suffix} indisponible ; scénario non exécuté.`);
      const api = await request.newContext({ baseURL: bff, extraHTTPHeaders: { Cookie: `medusa_customer_token=${token}` } });
      const native = await request.newContext({ baseURL: store, extraHTTPHeaders: { 'x-publishable-api-key': key, Authorization: `Bearer ${token}` } });
      contexts.push(api, native);
      if (!carts) return { api, native };
      const current = await api.get('/medusa-cart/current');
      expect(current.status(), `panier courant ${suffix}`).toBe(200);
      const cart = (await current.json()).cart;
      if (!cart?.id) throw new Error(`Panier ${suffix} absent ; scénario non exécuté.`);
      return { api, native, cart };
    }
    const a = await actor('A'), b = await actor('B');
    const guest = await request.newContext({ baseURL: bff });
    const nativeGuest = await request.newContext({ baseURL: store, extraHTTPHeaders: { 'x-publishable-api-key': key } });
    contexts.push(guest, nativeGuest);
    if (!carts) return { a, b, guest, nativeGuest, close: () => Promise.all(contexts.map(c => c.dispose())) };
    if (a.cart.id === b.cart.id || !a.cart.customer_id || !b.cart.customer_id || a.cart.customer_id === b.cart.customer_id) throw new Error('Paniers et propriétaires distincts requis ; scénario non exécuté.');
    for (const [label, actor] of [['A', a], ['B', b]]) {
      const response = await actor.api.get(`/medusa-cart/${encodeURIComponent(actor.cart.id)}`);
      expect(response.status(), `lecture propriétaire ${label}`).toBe(200);
      const owned = (await response.json()).cart;
      if (owned?.id !== actor.cart.id || !Array.isArray(owned.items)) throw new Error(`Panier propriétaire ${label} invalide ; scénario non exécuté.`);
      actor.cart = owned;
    }
    return { a, b, guest, nativeGuest, close: () => Promise.all(contexts.map(c => c.dispose())) };
  } catch (error) {
    await Promise.all(contexts.map(c => c.dispose()));
    throw error;
  }
}

const path = cart => `/medusa-cart/${encodeURIComponent(cart.id)}`;
const nativePath = cart => `/store/carts/${encodeURIComponent(cart.id)}`;

safeTest('SEC01 lectures Express', async () => {
  const s = await setup();
  try {
    if (!s.a.cart.items.length) throw new Error('Panier A absent ou vide ; scénario non exécuté.');
    expect((await s.b.api.get(path(s.a.cart))).status()).toBe(404);
    expect((await s.guest.get(path(s.a.cart))).status()).toBe(404);
    expect((await s.a.api.get(path(s.b.cart))).status()).toBe(404);
    const checkout = `/medusa-checkout/${encodeURIComponent(s.a.cart.id)}`;
    expect((await s.a.api.get(checkout)).status()).toBe(200);
    expect((await s.b.api.get(checkout)).status()).toBe(404);
  } finally { await s.close(); }
});

safeTest('SEC01 lectures Medusa directes', async () => {
  const s = await setup();
  try {
    expect((await s.a.native.get(nativePath(s.a.cart))).status()).toBe(200);
    expect((await s.b.native.get(nativePath(s.a.cart))).status()).toBe(404);
    expect((await s.nativeGuest.get(nativePath(s.a.cart))).status()).toBe(404);
  } finally { await s.close(); }
});

safeTest('SEC01 mutations croisées des paniers A et B', async () => {
  const s = await setup();
  try {
    if (!s.a.cart.items.length || !s.b.cart.items.length) throw new Error('Panier A absent ou vide ; scénario non exécuté.');
    const snapshot = cart => ({ customer_id: cart.customer_id, items: cart.items.map(({ id, variant_id, quantity }) => ({ id, variant_id, quantity })) });
    for (const [owner, visitor] of [[s.a, s.b], [s.b, s.a]]) {
      const before = snapshot(owner.cart), item = owner.cart.items[0];
      const response = await visitor.api.patch(`${path(owner.cart)}/items/${encodeURIComponent(item.id)}`, { data: { quantity: item.quantity + 1 } });
      const after = await owner.api.get(path(owner.cart));
      expect(after.status()).toBe(200);
      const unchanged = JSON.stringify(snapshot((await after.json()).cart)) === JSON.stringify(before);
      expect(response.status(), 'mutation croisée refusée').toBe(404);
      expect(unchanged, 'panier inchangé après refus').toBe(true);
    }
  } finally { await s.close(); }
});

safeTest('SEC01 commandes existantes Express et Medusa', async () => {
  const s = await setup({ carts: false });
  try {
    const customer = await s.a.native.get('/store/customers/me');
    expect(customer.status(), 'client A').toBe(200);
    const customerId = (await customer.json()).customer?.id;
    const list = await s.a.native.get('/store/orders?limit=100&fields=+customer_id');
    expect(list.status(), 'liste des commandes A').toBe(200);
    const orders = (await list.json()).orders || [];
    const order = [42, 41].map(number => orders.find(o => o.display_id === number)).find(Boolean) || orders[0];
    if (!order?.id) throw new Error('Aucune commande A existante ; scénario commandes non exécuté.');
    expect(Boolean(customerId) && order.customer_id === customerId, 'appartenance à A').toBe(true);
    expect(Number.isInteger(order.display_id), 'numéro de commande').toBe(true);
    console.log(`Commande sélectionnée : #${order.display_id}`);
    const id = encodeURIComponent(order.id);
    for (const [context, route] of [[s.a.api, `/medusa-orders/${id}`], [s.a.native, `/store/orders/${id}`]]) {
      const response = await context.get(route);
      expect(response.status()).toBe(200);
      expect((await response.json()).order?.id === order.id).toBe(true);
    }
    for (const [context, route, status, body] of [
      [s.b.api, `/medusa-orders/${id}`, 404, { error: 'order_not_found' }],
      [s.guest, `/medusa-orders/${id}`, 401, { error: 'authentication_required' }],
      [s.b.native, `/store/orders/${id}`, 404, { message: 'Order not found' }],
      [s.nativeGuest, `/store/orders/${id}`, 404, { message: 'Order not found' }],
    ]) {
      const response = await context.get(route);
      expect(response.status()).toBe(status);
      expect(JSON.stringify(await response.json()) === JSON.stringify(body)).toBe(true);
    }
  } finally { await s.close(); }
});

test('SEC01 six mutations invité', async ({ browser }) => {
  let s, context, stage = 'préconditions A/B';
  try {
    s = await setup();
    if (!s.a.cart.items.length || !s.b.cart.items.length) throw new Error();
    stage = 'ouverture du catalogue invité';
    context = await browser.newContext({ baseURL: bff });
    const page = await context.newPage();
    await page.goto('/');
    const productResponse = page.waitForResponse(r => r.url().startsWith(`${bff}/medusa-products/`) && r.request().method() === 'GET');
    await page.locator('#men-tshirt-products .product-card').first().click();
    const product = await (await productResponse).json();
    const variant = product.variants.find(v => v.available && v.price);
    if (!variant) throw new Error();
    for (const option of variant.options) {
      const candidates = await page.locator('.product-option-group .option-radio-btn').all();
      let found = false;
      for (const candidate of candidates) {
        if (await candidate.getAttribute('data-option-value') === option.value &&
            await candidate.evaluate(el => el.closest('.product-option-group').getAttribute('data-option-id')) === option.optionId) {
          await candidate.click(); found = true; break;
        }
      }
      if (!found) throw new Error();
    }
    stage = 'ajout invité : un panier persistant peut avoir été créé';
    console.log('Préparation : ajout invité déclenché ; un panier persistant peut être créé.');
    const added = page.waitForResponse(r => r.url() === `${bff}/medusa-cart/items` && r.request().method() === 'POST');
    await page.locator('.cart-btn').click();
    const response = await added;
    if (response.status() !== 200) throw new Error();
    const cart = (await response.json()).cart;
    if (!cart?.id || cart.customer_id || cart.items?.length !== 1 || cart.items[0].quantity !== 1 || cart.items[0].variant_id !== variant.id) throw new Error();
    await expect.poll(() => page.evaluate(id => sessionStorage.getItem('medusa_cart_id') === id, cart.id)).toBe(true);
    stage = 'lecture légitime et preuve invitée';
    const guest = context.request;
    const read = await guest.get(path(cart));
    if (read.status() !== 200 || (await read.json()).cart?.id !== cart.id) throw new Error();
    if (new Set([s.a.cart.id, s.b.cart.id, cart.id]).size !== 3) throw new Error();
    console.log('Préparation : panier invité créé et session légitime établie.');
    const snapshot = c => JSON.stringify({ customer_id: c.customer_id, items: c.items.map(({ id, variant_id, quantity }) => ({ id, variant_id, quantity })) });
    const guestOwner = { api: guest, cart };
    const cases = [
      ['a invité vers A', s.a, guest, false], ['b invité vers B', s.b, guest, false],
      ['c A vers invité', guestOwner, s.a.api, false], ['d B vers invité', guestOwner, s.b.api, false],
      ['e Express sans preuve', guestOwner, s.guest, false], ['f Medusa sans preuve', guestOwner, s.nativeGuest, true],
    ];
    for (const [label, owner, visitor, native] of cases) {
      stage = `${label} : lecture avant mutation`;
      const beforeResponse = await owner.api.get(path(owner.cart));
      if (beforeResponse.status() !== 200) throw new Error();
      const before = (await beforeResponse.json()).cart;
      if (!before?.items?.length) throw new Error();
      const item = before.items[0];
      const route = native ? `${nativePath(before)}/line-items/${encodeURIComponent(item.id)}` : `${path(before)}/items/${encodeURIComponent(item.id)}`;
      stage = `${label} : mutation et lecture après`;
      const mutation = native ? await visitor.post(route, { data: { quantity: item.quantity + 1 } }) : await visitor.patch(route, { data: { quantity: item.quantity + 1 } });
      const afterResponse = await owner.api.get(path(owner.cart));
      if (afterResponse.status() !== 200) throw new Error();
      const unchanged = snapshot(before) === snapshot((await afterResponse.json()).cart);
      if (mutation.status() !== 404 || !unchanged) {
        console.log(`${label} : FAIL (refus attendu ou invariance absent).`);
        throw new Error();
      }
      console.log(`${label} : PASS`);
    }
  } catch (error) {
    throw new Error(`Campagne SEC-01 arrêtée à l’étape ${stage} ; détails sensibles masqués.`);
  } finally {
    if (context) await context.close();
    if (s) await s.close();
  }
});
