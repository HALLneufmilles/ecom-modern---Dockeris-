"use strict";

const sellerListing = document.querySelector(".product-listing");
const sellerCards = sellerListing.querySelector(".product-container");
const sellerDelete = sellerListing.querySelector(".delete-alert");
const sellerDeleteConfirm = sellerDelete.querySelector(".delete-btn");
const deleteUnavailable = sellerDeleteConfirm.title;
sellerDelete.querySelector(".close-btn").addEventListener("click", () => {
  sellerDelete.style.display = "";
});

function createSellerCard(product) {
  const card = document.createElement("div");
  card.className = "product-card";
  card.innerHTML = `
    <div class="product-image">
      <img class="product-thumb" alt="">
      <button class="card-action-btn edit-btn" aria-label="Modifier"><img src="/img/edit.png" alt=""></button>
      <button class="card-action-btn open-btn" aria-label="Ouvrir"><img src="/img/open.png" alt=""></button>
      <button class="card-action-btn delete-popup-btn" aria-label="Supprimer"><img src="/img/delete.png" alt=""></button>
    </div>
    <div class="product-info">
      <h2 class="product-brand"></h2>
      <p class="product-short-des"></p>
      <span class="price"></span> <span class="actual-price"></span>
    </div>`;
  const image = card.querySelector(".product-thumb");
  image.src = product.thumbnail || product.images?.[0]?.url || "/img/no image.png";
  if (product.status !== "published") {
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = product.status === "draft" ? "Draft" : product.status;
    image.before(tag);
  }
  card.querySelector(".product-brand").textContent = product.title;
  card.querySelector(".product-short-des").textContent = product.subtitle || product.description;
  const price = product.variants?.find((variant) => variant.calculated_price)?.calculated_price;
  if (price?.calculated_amount != null && price.currency_code) {
    const currency = new Intl.NumberFormat("fr-FR", { style: "currency", currency: price.currency_code });
    card.querySelector(".price").textContent = currency.format(price.calculated_amount);
    if (price.original_amount > price.calculated_amount) {
      card.querySelector(".actual-price").textContent = currency.format(price.original_amount);
    }
  }
  const id = encodeURIComponent(product.id);
  card.querySelector(".edit-btn").onclick = () => { location.href = "/seller/edit/" + id; };
  const open = card.querySelector(".open-btn");
  open.disabled = product.status !== "published";
  open.onclick = () => { location.href = "/products/" + id; };
  card.querySelector(".delete-popup-btn").onclick = () => {
    sellerDelete.querySelector(".text").textContent =
      "are you sure ? you want to delete this product — " + product.title + " · " + deleteUnavailable;
    sellerDelete.style.display = "flex";
  };
  sellerCards.append(card);
}
