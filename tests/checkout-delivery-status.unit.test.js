const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../public/js/checkout.js"), "utf8");
const update = source.slice(source.indexOf("const updateShippingMethod ="), source.indexOf("const renderShippingOptions ="));
const guestNotice = source.slice(source.indexOf("const showGuestPaymentUnavailable ="), source.indexOf("const showCheckoutLoadError ="));

for (const [label, available, failure, finalStatus] of [
  ["payment available", true, null, ""],
  ["guest payment unavailable", false, null, "Le paiement pour les invités est temporairement indisponible."],
  ["shipping failure", true, new Error("Delivery failed"), "Delivery failed"],
  ["inventory failure", true, Object.assign(new Error(), { code: "insufficient_inventory" }), "Inventory error"],
  ["cart error during refresh", true, null, "Cart error"],
]) {
  test(label, async () => {
    let finish;
    let requests = 0;
    let renders = 0;
    let isError = false;
    const cart = { id: "cart_test", items: [{}] };
    const checkoutStatus = { textContent: "" };
    const context = {
      Headers, checkoutCart: cart, checkoutStatus, checkoutBusy: false, checkoutReady: true,
      paymentPrepared: false, checkoutPaymentAvailable: available,
      syncShippingSelection() {}, clearAddressErrors() {}, collectAddress: () => ({}),
      validateCheckoutEmail: () => true, validateAddress: () => true, collectCheckoutEmail: () => "guest@example.test",
      setCheckoutBusy: busy => { context.checkoutBusy = busy; },
      setCheckoutStatus(message, error = false) { checkoutStatus.textContent = message; isError = error; },
      showInventoryCheckoutError() { context.setCheckoutStatus("Inventory error", true); },
      renderCart(result) {
        assert.equal(result, cart);
        renders++;
        if (label === "cart error during refresh") context.setCheckoutStatus("Cart error", true);
      },
      requestCheckout() {
        requests++;
        return new Promise((resolve, reject) => {
          finish = () => failure ? reject(failure) : resolve({ cart });
        });
      },
    };
    const select = vm.runInNewContext(guestNotice + update + "\nupdateShippingMethod", context);
    const pending = select("standard");
    assert.equal(checkoutStatus.textContent, "Updating delivery method...");
    assert.equal(context.checkoutBusy, true);
    await select("express");
    assert.equal(requests, 1);
    finish();
    await pending;
    assert.equal(checkoutStatus.textContent, finalStatus);
    assert.equal(isError, Boolean(failure) || label === "cart error during refresh");
    assert.equal(context.checkoutBusy, false);
    assert.equal(renders, failure ? 0 : 1);
  });
}
