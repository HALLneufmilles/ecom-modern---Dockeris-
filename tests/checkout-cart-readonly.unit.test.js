const assert = require("node:assert/strict");
const fs = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync("public/js/cart.js", "utf8");
const markup = source.slice(0, source.indexOf("const normalizeMedusaItem"));
const render = source.slice(source.indexOf("const renderCart ="), source.indexOf("  return cart;", source.indexOf("const renderCart ="))) + "return cart; };";
const line = { id: "line_test", name: "Veste", image: "veste.png", shortDes: "Noir / M", quantity: 2, lineTotal: 50 };

for (const [readOnly, authenticated] of [[true, true], [true, false], [false, true], [false, false]]) {
  test(`cart rendering: readOnly=${readOnly}, authenticated=${authenticated}`, () => {
    let bound = false;
    const cartElement = {
      innerHTML: "",
      hasAttribute: name => name === "data-cart-readonly" && readOnly,
      insertAdjacentHTML(_position, html) { this.innerHTML += html; },
    };
    const window = {
      storefrontConfig: { features: { wishlist: true } },
      customerSessionState: { status: authenticated ? "authenticated" : "anonymous" },
      dispatchEvent() {},
    };
    const renderCart = vm.runInNewContext(markup + render + "\nrenderCart", {
      document: { querySelector: selector => selector === ".cart" ? cartElement : {} },
      window, CustomEvent: class {}, inventoryLimitedLineIds: new Set(),
      normalizeMedusaItem: item => item, inventoryMessageForLine() {},
      renderCartInventoryStatus() {}, syncCartCheckoutAvailability() {},
      bindCartEvents() { bound = true; },
    });
    const cart = { items: [line], item_subtotal: 50 };
    renderCart(cart);
    for (const content of [/veste\.png/, /Veste/, /Noir \/ M/, /item-count">2</, /\$50\.00/]) {
      assert.match(cartElement.innerHTML, content);
    }
    for (const control of [/counter-btn decrement/, /counter-btn increment/, /sm-delete-btn/]) {
      assert.equal(control.test(cartElement.innerHTML), !readOnly);
    }
    assert.equal(/cart-wishlist-move-btn/.test(cartElement.innerHTML), !readOnly && authenticated);
    assert.equal(bound, !readOnly);
    assert.equal(window.currentMedusaCart, cart);
  });
}
