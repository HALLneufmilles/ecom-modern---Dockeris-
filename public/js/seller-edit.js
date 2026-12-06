"use strict";

async function loadSellerProduct() {
  const productId = location.pathname.split("/").at(-1);
  const response = await fetch("/seller/catalogue/" + productId);
  if (response.status === 401) {
    location.replace("/seller");
    return;
  }
  if (!response.ok) throw new Error("Fiche produit indisponible.");
  const product = await response.json();
  const set = (id, value) => { document.getElementById(id).value = value ?? ""; };
  set("product-name", product.title);
  set("short-des", product.subtitle);
  set("des", product.description);
  set("selected", product.tags?.map(({ value }) => value).join(", "));
  const price = product.variants?.find((variant) => variant.calculated_price)?.calculated_price;
  set("actual-price", price?.original_amount);
  set("sell-price", price?.calculated_amount);
  if (price?.original_amount > 0) {
    set("discount", Math.round(100 * (1 - price.calculated_amount / price.original_amount)));
  }
  const sizes = new Set(product.options?.filter(({ title }) => /^(size|taille)$/i.test(title))
    .flatMap(({ values }) => values.map(({ value }) => value.toLowerCase())));
  document.querySelectorAll(".size-checkbox").forEach((input) => { input.checked = sizes.has(input.value); });
  const images = product.images?.map(({ url }) => url) ?? [];
  const showImage = (element, url) => {
    if (!url) return;
    const image = new URL(url, location.origin);
    if (image.protocol === "https:" || image.protocol === "http:") {
      element.style.backgroundImage = "url(" + JSON.stringify(image.href) + ")";
    }
  };
  showImage(document.querySelector(".product-image"), product.thumbnail || images[0]);
  document.querySelectorAll(".upload-image").forEach((element, index) => showImage(element, images[index]));
}

document.querySelectorAll(".form input, .form textarea, .form button:not(.btn)").forEach((element) => {
  if (element.matches("textarea, input[type=text], input[type=number]")) {
    element.readOnly = true;
  } else if (element.matches("input")) {
    element.disabled = true;
  } else {
    element.hidden = true;
  }
});
loadSellerProduct().catch(() => {
  document.querySelector(".alert-msg").textContent = "Fiche produit indisponible.";
  document.querySelector(".alert-box").classList.add("show");
}).finally(() => { document.querySelector(".loader").style.display = "none"; });
