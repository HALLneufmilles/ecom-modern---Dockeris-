const { test, expect } = require("@playwright/test");

test("F-08 - affiche le catalogue Seller et ouvre les actions", async ({ page }) => {
  const product = {
    id: "prod_fixture",
    title: "Produit Playwright",
    subtitle: "Description courte",
    description: "Description complète",
    status: "published",
    images: [{ url: "/img/card1.png" }],
    variants: [{ calculated_price: { calculated_amount: 25, original_amount: 40, currency_code: "eur" } }],
  };
  await page.route("**/seller/access/profile", (route) => route.fulfill({
    json: { fullName: "Administrateur Playwright", company: { name: "Boutique Playwright" } },
  }));
  await page.route("**/seller/catalogue", (route) => route.fulfill({
    json: [product, { ...product, id: "prod_draft", title: "Brouillon", status: "draft" }],
  }));
  await page.route("**/seller/catalogue/prod_fixture", (route) => route.fulfill({ json: product }));
  // The actual protected HTML route is covered by the isolated HTTP integration.
  await page.route("**/seller/edit/prod_fixture", (route) => route.fulfill({
    path: require("node:path").join(__dirname, "../public/addProduct.html"),
    contentType: "text/html",
  }));
  await page.route("**/products/prod_fixture", (route) => route.fulfill({ body: "Fiche publique" }));

  await page.goto("http://127.0.0.1:5000/seller");
  await expect(page.locator(".product-card")).toHaveCount(2);
  const card = page.locator(".product-card").filter({ hasText: product.title });
  await expect(card.locator(".product-short-des")).toHaveText(product.subtitle);
  await expect(card.locator(".price")).toContainText("25");
  await expect(card.locator(".actual-price")).toContainText("40");
  await expect(page.locator(".tag")).toHaveText("Draft");
  const addButton = page.locator(".add-product .btn");
  await expect(addButton).toHaveJSProperty("disabled", true);
  await expect(addButton).toHaveCSS("cursor", "not-allowed");
  await expect(addButton).toHaveAttribute("title", "Ajout temporairement indisponible");
  const productImage = card.locator(".product-image");
  await productImage.hover();
  await card.getByRole("button", { name: "Supprimer" }).click();
  const dialog = page.locator(".delete-alert");
  await expect(dialog).toContainText(product.title);
  const deleteButton = dialog.locator(".delete-btn");
  await expect(deleteButton).toHaveJSProperty("disabled", true);
  await expect(deleteButton).toHaveCSS("cursor", "not-allowed");
  await expect(deleteButton).toHaveAttribute("title", "Suppression temporairement indisponible");
  await dialog.locator(".close-btn").click();
  await expect(dialog).toBeHidden();

  await productImage.hover();
  await card.getByRole("button", { name: "Ouvrir" }).click();
  await expect(page).toHaveURL(/\/products\/prod_fixture$/);
  await page.goBack();
  await productImage.hover();
  await card.getByRole("button", { name: "Modifier" }).click();
  await expect(page).toHaveURL(/\/seller\/edit\/prod_fixture$/);
  await expect(page.locator("#product-name")).toHaveValue(product.title);
  await expect(page.locator("#des")).toHaveValue(product.description);
  for (const id of ["#add-btn", "#save-btn"]) {
    const button = page.locator(id);
    await expect(button).toHaveJSProperty("disabled", true);
    await expect(button).toHaveCSS("cursor", "not-allowed");
    await expect(button).toHaveAttribute("title", "Enregistrement temporairement indisponible");
  }
});
