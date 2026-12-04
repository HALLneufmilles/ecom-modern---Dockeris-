const { test, expect } = require("@playwright/test");
const admin = require("firebase-admin");
const dotenv = require("dotenv");

dotenv.config();

// Connexion Firestore uniquement pour nettoyer les données du test.
if (!admin.apps.length) {
  const serviceAccount = {
    type: process.env.TYPE,
    project_id: process.env.PROJECT_ID,
    private_key_id: process.env.PRIVATE_KEY_ID,
    private_key: process.env.PRIVATE_KEY ? process.env.PRIVATE_KEY.replace(/\\n/gm, "\n") : undefined,
    client_email: process.env.CLIENT_EMAIL,
    client_id: process.env.CLIENT_ID,
    auth_uri: process.env.AUTH_URI,
    token_uri: process.env.TOKEN_URI,
    auth_provider_x509_cert_url: process.env.AUTH_PROVIDER,
    client_x509_cert_url: process.env.CLIENT_X509
  };

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
}

const db = admin.firestore();

test("F-01 / F-02 / F-03 - inscription, déconnexion et reconnexion", async ({ page }) => {
  const email = `playwright-${Date.now()}@example.test`;
  const password = "Baseline123!";
  const guestContexts = [];
  const snapshot = (cart) => ({
    id: cart.id, customer_id: cart.customer_id || null,
    items: cart.items.map(({ id, variant_id, quantity }) => ({ id, variant_id, quantity })),
  });
  const createGuestCart = async (variantId) => {
    const context = await page.context().browser().newContext();
    guestContexts.push(context);
    const guestPage = await context.newPage();
    await guestPage.goto(new URL("/", page.url()).href);
    const result = await guestPage.evaluate(async (variantId) => {
      const response = await fetch("/medusa-cart/items", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId, quantity: 1 }),
      });
      return { status: response.status, body: await response.json() };
    }, variantId);
    expect(result.status).toBe(200);
    const proof = (await context.cookies()).find((cookie) => cookie.name === "mvdw_guest_cart_proof");
    expect(proof).toBeTruthy();
    return { guestPage, cart: result.body.cart, proof };
  };
  const readGuestCart = async ({ guestPage, cart }) => {
    const result = await guestPage.evaluate(async (id) => {
      const response = await fetch(`/medusa-cart/${encodeURIComponent(id)}`);
      return { status: response.status, body: await response.json() };
    }, cart.id);
    expect(result.status).toBe(200);
    return result.body.cart;
  };

  try {
    await page.goto("/");
    const initialCart = await page.evaluate(async () => {
      localStorage.clear();
      sessionStorage.clear();
      const products = await fetch("/medusa-home-products").then((response) => response.json());
      const product = await fetch(`/medusa-products/${products[0].id}`).then((response) => response.json());
      const variant = product.variants.find((item) => item.available && item.price);
      const { cart } = await fetch("/medusa-cart/items", {
        method: "POST",
        headers: new Headers({ "Content-Type": "application/json" }),
        body: JSON.stringify({ variantId: variant.id, quantity: 1 }),
      }).then((response) => response.json());
      sessionStorage.setItem("medusa_cart_id", cart.id);
      return {
        id: cart.id,
        variantId: variant.id,
        customerId: cart.customer_id || null,
        itemId: cart.items[0].id,
        itemSubtotal: Number(cart.item_subtotal),
      };
    });

    // ---------------------------------
    // F-01 - INSCRIPTION
    // ---------------------------------

    const otherSignupCart = await createGuestCart(initialCart.variantId);
    expect(initialCart.customerId).toBeNull();
    expect(otherSignupCart.cart.id).not.toBe(initialCart.id);
    const otherSignupBefore = snapshot(await readGuestCart(otherSignupCart));
    expect(otherSignupBefore.customer_id).toBeNull();
    await page.goto("/signup");

    await expect(page.locator("#name")).toHaveAttribute("placeholder", "Username");
    await page.locator("#name").fill("Playwright Test");
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(password);
    await page.locator("#number").fill("0612345678");

    await expect(page.locator("#terms-and-cond")).toBeChecked();

    // Le cookie signé, et non un ancien identifiant d'onglet, désigne le panier invité à rattacher.
    await page.evaluate(() => sessionStorage.setItem("medusa_cart_id", "cart_stale_signup_tab"));

    await page.locator(".submit-btn").click();

    // Après inscription, l'application doit revenir sur l'accueil.
    await expect(page).toHaveURL(/\/$/);

    // Vérifier la session créée dans le navigateur.
    let user = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user")));

    expect(user).not.toBeNull();
    expect(user.email).toBe(email);
    expect(user.name).toBe("Playwright Test");
    expect(await page.evaluate(() => sessionStorage.getItem("medusa_cart_id"))).toBe(initialCart.id);
    expect(await page.evaluate(() => localStorage.getItem("cart"))).toBeNull();
    const attachedCart = await page.evaluate(async (id) => {
      const response = await fetch(`/medusa-cart/${encodeURIComponent(id)}`);
      return { status: response.status, body: await response.json() };
    }, initialCart.id);
    expect(attachedCart.status).toBe(200);
    expect(attachedCart.body.cart.customer_id).toBeTruthy();
    expect(attachedCart.body.cart.items).toHaveLength(1);
    expect(attachedCart.body.cart.items[0]).toMatchObject({ id: initialCart.itemId, variant_id: initialCart.variantId, quantity: 1 });
    expect(snapshot(await readGuestCart(otherSignupCart))).toEqual(otherSignupBefore);

    // ---------------------------------
    // F-03 - DÉCONNEXION
    // ---------------------------------

    await page.locator("#user-img").click();

    const userButton = page.locator("#user-btn");

    await expect(userButton).toHaveText(/log out/i);

    // await userButton.click();

    // await page.waitForFunction(() => sessionStorage.getItem("user") === null);

    // user = await page.evaluate(() => sessionStorage.getItem("user"));

    // expect(user).toBeNull();

    const saveStateResponsePromise = page.waitForResponse((response) => {
      return response.url().endsWith("/save-user-state") && response.request().method() === "POST";
    });
    const logoutResponsePromise = page.waitForResponse((response) => (
      response.url().endsWith("/logout") && response.request().method() === "POST"
    ));

    await userButton.click();

    // La déconnexion sauvegarde d'abord les données.
    const saveStateResponse = await saveStateResponsePromise;
    const logoutResponse = await logoutResponsePromise;

    expect(saveStateResponse.status()).toBe(200);
    expect(logoutResponse.status()).toBe(200);

    // Après location.replace("/"), la nouvelle page doit considérer
    // l'utilisateur comme déconnecté.
    await expect(page.locator("#user-btn")).toHaveText(/log in/i);

    // Maintenant seulement, le nouveau contexte de page est stable.
    user = await page.evaluate(() => sessionStorage.getItem("user"));

    expect(user).toBeNull();
    expect(await page.evaluate(() => sessionStorage.getItem("medusa_cart_id"))).toBeNull();
    const anonymousCartResponse = await page.evaluate(async (cartId) => (
      fetch(`/medusa-cart/${encodeURIComponent(cartId)}`).then((response) => response.status)
    ), initialCart.id);
    expect(anonymousCartResponse).toBe(404);
    const anonymousCurrentCart = await page.evaluate(async () => (
      fetch("/medusa-cart/current").then((response) => response.json())
    ));
    expect(anonymousCurrentCart.cart).toBeNull();

    // ---------------------------------
    // F-02 - CONNEXION
    // ---------------------------------

    const loginGuestCart = await createGuestCart(initialCart.variantId);
    expect(loginGuestCart.cart.id).not.toBe(initialCart.id);
    const loginGuestBefore = snapshot(await readGuestCart(loginGuestCart));
    expect(loginGuestBefore.customer_id).toBeNull();
    await page.context().addCookies([loginGuestCart.proof]);
    await page.goto("/login");

    await page.locator("#email").fill(email);
    await page.locator("#password").fill(password);

    await page.locator(".submit-btn").click();

    await expect(page).toHaveURL(/\/$/);

    user = await page.evaluate(() => JSON.parse(sessionStorage.getItem("user")));

    expect(user).not.toBeNull();
    expect(user.email).toBe(email);
    expect(user.name).toBe("Playwright Test");

    const restoredCartId = await page.evaluate(() => sessionStorage.getItem("medusa_cart_id"));
    expect(restoredCartId).toBe(initialCart.id);
    const restoredCart = await page.evaluate(async (cartId) => {
      const response = await fetch(`/medusa-cart/${cartId}`);
      return (await response.json()).cart;
    }, restoredCartId);
    expect(restoredCart.items).toHaveLength(1);
    expect(restoredCart.items[0].variant_id).toBe(initialCart.variantId);
    expect(restoredCart.items[0].quantity).toBe(1);
    expect(restoredCart.customer_id).toBe(attachedCart.body.cart.customer_id);
    expect(snapshot(await readGuestCart(loginGuestCart))).toEqual(loginGuestBefore);
    const currentCustomerCart = await page.evaluate(async () => (
      fetch("/medusa-cart/current").then((response) => response.json())
    ));
    expect(currentCustomerCart.cart.id).toBe(initialCart.id);
    expect(await page.evaluate(() => localStorage.getItem("cart"))).toBeNull();

    await page.goto("/checkout");
    await page.locator("#last_name").fill("Livraison");
    await page.locator("#first_name").fill("Camille");
    await page.locator("#address").fill("10 rue du Test");
    await page.locator("#street").fill("Rue du Test");
    await page.locator("#city").fill("La Rochelle");
    await page.locator("#state").fill("Charente-Maritime");
    await page.locator("#pincode").fill("17000");
    await expect(page.locator(".shipping-option")).toHaveCount(2);

    const selectShipping = async (label) => {
      const input = page.locator(".shipping-option").filter({ hasText: label }).locator("input");
      const shippingOptionId = await input.inputValue();
      const responsePromise = page.waitForResponse((response) => (
        response.url().endsWith(`/medusa-checkout/${initialCart.id}/shipping`)
        && response.request().method() === "POST"
      ));
      await input.click();
      return {
        cart: (await (await responsePromise).json()).cart,
        shippingOptionId,
      };
    };
    const expectCartTotals = (cart, shippingTotal) => {
      expect(Number(cart.shipping_total)).toBe(shippingTotal);
      expect(Number(cart.total)).toBe(
        Number(cart.item_subtotal)
        + Number(cart.shipping_total)
        + Number(cart.tax_total || 0)
        - Number(cart.discount_total || 0)
      );
    };
    const { cart: standardCart, shippingOptionId: standardOptionId } = await selectShipping("Standard Shipping");
    expect(standardCart.shipping_address.first_name).toBe("Camille");
    expect(standardCart.shipping_address.last_name).toBe("Livraison");
    expect(standardCart.shipping_address.first_name).not.toBe("Playwright");
    expect(standardCart.shipping_address.last_name).not.toBe("Test");
    expect(standardCart.shipping_methods).toHaveLength(1);
    expect(standardCart.shipping_methods[0].shipping_option_id).toBe(standardOptionId);
    expect(Number(standardCart.item_subtotal)).toBe(initialCart.itemSubtotal);
    expectCartTotals(standardCart, 0);
    expect(Number(standardCart.total)).toBe(Number(standardCart.item_subtotal));
    await expect(page.locator('[data-summary="shipping_total"]')).toHaveText("0,00 €");
    await expect(page.locator('[data-summary="total"]')).toHaveText(new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: "EUR",
    }).format(Number(standardCart.total)));

    const { cart: expressCart, shippingOptionId: expressOptionId } = await selectShipping("Express Shipping");
    expect(expressCart.shipping_methods).toHaveLength(1);
    expect(expressCart.shipping_methods[0].shipping_option_id).toBe(expressOptionId);
    expect(Number(expressCart.item_subtotal)).toBe(initialCart.itemSubtotal);
    expectCartTotals(expressCart, 10);
    expect(Number(expressCart.total)).toBe(Number(expressCart.item_subtotal) + 10);
    await expect(page.locator(".checkout-status")).not.toHaveText("Unable to update the delivery method.");
    await expect(page.locator('[data-summary="shipping_total"]')).toHaveText("10,00 €");
    await expect(page.locator('[data-summary="total"]')).toHaveText(new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: "EUR",
    }).format(Number(expressCart.total)));

    const { cart: restoredStandardCart, shippingOptionId: restoredStandardOptionId } = await selectShipping("Standard Shipping");
    expect(restoredStandardCart.shipping_methods).toHaveLength(1);
    expect(restoredStandardCart.shipping_methods[0].shipping_option_id).toBe(restoredStandardOptionId);
    expectCartTotals(restoredStandardCart, 0);
    expect(Number(restoredStandardCart.total)).toBe(Number(restoredStandardCart.item_subtotal));
  } finally {
    await Promise.all(guestContexts.map((context) => context.close()));
    // Nettoyage systématique des données du compte de test.
    await Promise.all([
      db.collection("users").doc(email).delete(),
      db.collection("sellers").doc(email).delete()
    ]);
  }
});
