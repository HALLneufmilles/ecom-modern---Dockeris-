import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { completeCartWorkflow } from "@medusajs/medusa/core-flows"
import { getCartInventoryAvailability } from "../../utils/cart-inventory-availability"

completeCartWorkflow.hooks.validate(async ({ cart }, { container }) => {
  if (process.env.MVDW_PAY_PROTECTION_ENABLED === "true") {
    const database = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
    const checkout = await database.raw(
      `SELECT s.id FROM payment_session s JOIN cart_payment_collection cp ON cp.payment_collection_id=s.payment_collection_id
       WHERE cp.cart_id=? AND s.provider_id='pp_stripe-checkout_stripe-checkout'
       AND cp.deleted_at IS NULL AND s.deleted_at IS NULL LIMIT 1`, [cart.id]
    )
    if (checkout.rows.length) {
      const { validateProtectedCart } = require("../../modules/stripe-reconciliation/checkout-protection") as typeof import("../../modules/stripe-reconciliation/checkout-protection")
      validateProtectedCart(cart)
    }
  }
  const inventory = await getCartInventoryAvailability({ container, cart })
  if (!inventory.sufficient) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "insufficient_inventory"
    )
  }
})
