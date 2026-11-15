import Stripe from "stripe"
import type { MedusaContainer } from "@medusajs/framework/types"
import { checkoutProtectionEnabled } from "../modules/stripe-reconciliation/checkout-protection"
import { recoverCheckoutReceipts } from "../modules/stripe-reconciliation/checkout-recovery"
import { mapStripeBillingAddress } from "../api/hooks/stripe-checkout/route"

export default async function recoverProtectedCheckout(container: MedusaContainer) {
  if (!checkoutProtectionEnabled()) return
  const key=process.env.STRIPE_API_KEY || ""
  if (process.env.STRIPE_CHECKOUT_ENVIRONMENT!=="test" || !/^(sk|rk)_test_/.test(key)) {
    throw Error("Protected Checkout requires Stripe test configuration")
  }
  const results=await recoverCheckoutReceipts(container,new Stripe(key),mapStripeBillingAddress)
  const logger=container.resolve("logger")
  for (const result of results) if (!result.ok) {
    logger.warn("Protected Checkout recovery requires attention: "+result.code)
  }
}
export const config={name:"recover-protected-checkout",schedule:"*/10 * * * *"}
