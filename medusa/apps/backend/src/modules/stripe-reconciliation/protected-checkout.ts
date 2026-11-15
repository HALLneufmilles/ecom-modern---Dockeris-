import type Stripe from "stripe"
import { updateCartWorkflow } from "@medusajs/medusa/core-flows"
import { ContainerRegistrationKeys, Modules, PaymentActions } from "@medusajs/framework/utils"
import { withCartLock } from "./cart-lock"
import { withProtectedCheckout } from "./checkout-protection"
import { verifyCheckoutConfirmation } from "./checkout-confirmation"
import { completeCartWithCompensation } from "./complete-cart"
import { CartCompensation } from "./cart-compensation"
import { paymentAmountMinor } from "./correlate-session"
import { acknowledgeRetiredCompensation } from "./compensated-event"

type BillingMapper = (details: Stripe.Checkout.Session.CustomerDetails | null) => any
const supported = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"])

export async function processCheckoutSession(container: any, stripe: Stripe, sessionId: string,
  mapBilling: BillingMapper, signed?: Stripe.Checkout.Session, providerPayload?: any) {
  const database = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  if (await acknowledgeRetiredCompensation(database,stripe,sessionId,signed)) return null
  const initial = await verifyCheckoutConfirmation(query.graph.bind(query), stripe, sessionId, signed)
  return withCartLock(database, initial.cartId, async () => {
    // Re-read the association under the same lock used for completion/refunds.
    const proof = await verifyCheckoutConfirmation(query.graph.bind(query), stripe, sessionId, signed)
    if (proof.cartId !== initial.cartId) throw Error("Checkout association changed")
    const raw = await stripe.checkout.sessions.retrieve(sessionId)
    const billing = mapBilling(raw.customer_details)
    if (!billing) throw Object.assign(Error("Checkout billing address unavailable"), { code: "CHECKOUT_BILLING_MISSING" })
    if (!proof.orderId && !["succeeded","no_payment_required"].includes(proof.financialStatus)) {
      const resolved = (await database.raw(
        `SELECT r.stripe_session_id FROM reconciliation_checkout_receipt r
         JOIN payment p ON p.payment_session_id=r.payment_session_id
         JOIN reconciliation_refund_operation o ON o.payment_id=p.id
         WHERE r.stripe_session_id=? AND r.cart_id=? AND o.operation_id='cart_compensation_' || p.id
         AND o.state='completed' AND r.state='compensated' AND p.deleted_at IS NULL`,
        [sessionId,proof.cartId]
      )).rows
      if (proof.financialStatus === "refunded" && resolved.length === 1) return null
      throw Object.assign(Error("Refunded payment requires resolution"),{code:"CHECKOUT_REVIEW_REQUIRED"})
    }
    await database.raw(
      `INSERT INTO reconciliation_checkout_receipt
       (stripe_session_id,stripe_account_id,cart_id,payment_session_id,payment_collection_id,amount_minor,currency)
       VALUES (?,?,?,?,?,?,?) ON CONFLICT DO NOTHING`,
      [sessionId,proof.accountId,proof.cartId,proof.paymentSessionId,proof.collectionId,proof.session.amount,proof.session.currency]
    )
    const receipt = (await database.raw("SELECT * FROM reconciliation_checkout_receipt WHERE stripe_session_id=?", [sessionId])).rows[0]
    if (!receipt || receipt.stripe_account_id !== proof.accountId || receipt.cart_id !== proof.cartId ||
        receipt.payment_session_id !== proof.paymentSessionId || receipt.payment_collection_id !== proof.collectionId ||
        Number(receipt.amount_minor) !== proof.session.amount || receipt.currency !== proof.session.currency) {
      throw Object.assign(Error("Stored Checkout receipt conflicts"), { code: "CHECKOUT_RECEIPT_CONFLICT" })
    }
    if (proof.orderId) {
      const captured = (await database.raw(
        "SELECT payment_session_id FROM payment WHERE payment_collection_id=? AND captured_at IS NOT NULL AND deleted_at IS NULL",
        [proof.collectionId]
      )).rows
      if (captured.length !== 1 || captured[0].payment_session_id !== proof.paymentSessionId) {
        await database.raw("UPDATE reconciliation_checkout_receipt SET state='needs_review',last_code='CHECKOUT_ORDER_PAYMENT_UNCERTAIN',updated_at=now() WHERE stripe_session_id=?", [sessionId])
        throw Object.assign(Error("Order payment association uncertain"),{code:"CHECKOUT_REVIEW_REQUIRED"})
      }
      await database.raw("UPDATE reconciliation_checkout_receipt SET state='completed',order_id=?,updated_at=now() WHERE stripe_session_id=?", [proof.orderId,sessionId])
      return proof.orderId
    }
    if (["needs_review","compensated"].includes(receipt.state)) {
      throw Object.assign(Error("Checkout requires resolution"), { code: "CHECKOUT_REVIEW_REQUIRED" })
    }
    return withProtectedCheckout(proof.cartId, async () => {
      try {
        const payment = container.resolve(Modules.PAYMENT)
        if (providerPayload) {
          const parsed = await payment.getWebhookActionAndData({provider:"stripe-checkout_stripe-checkout",payload:providerPayload})
          if (parsed.action !== PaymentActions.SUCCESSFUL || parsed.data?.session_id !== proof.paymentSessionId ||
              paymentAmountMinor(String(parsed.data.amount),proof.session.currency!) !== proof.session.amount) {
            throw Object.assign(Error("Provider confirmation differs"),{code:"CHECKOUT_PROVIDER_CONFLICT"})
          }
        }
        const associations = (await database.raw(
          `SELECT s.id FROM payment_session s JOIN cart_payment_collection cp ON cp.payment_collection_id=s.payment_collection_id
           JOIN payment_collection pc ON pc.id=s.payment_collection_id JOIN cart c ON c.id=cp.cart_id
           WHERE s.id=? AND cp.cart_id=? AND s.provider_id='pp_stripe-checkout_stripe-checkout'
           AND s.deleted_at IS NULL AND cp.deleted_at IS NULL AND pc.deleted_at IS NULL AND c.deleted_at IS NULL
           AND c.customer_id IS NOT NULL`,
          [proof.paymentSessionId,proof.cartId]
        )).rows
        if (associations.length !== 1) throw Object.assign(Error("Active payment association missing"), { code: "CHECKOUT_ASSOCIATION_UNCERTAIN" })
        const payments = (await database.raw("SELECT id,captured_at FROM payment WHERE payment_session_id=? AND deleted_at IS NULL", [proof.paymentSessionId])).rows
        if (payments.length > 1) throw Object.assign(Error("Multiple payments"), { code: "CHECKOUT_ASSOCIATION_UNCERTAIN" })
        let captured = payments[0]
        if (captured) await new CartCompensation(database).assertPaymentReusable(captured.id)
        await updateCartWorkflow(container).run({input:{id:proof.cartId,billing_address:billing}})
        if (!captured) captured = await payment.authorizePaymentSession(proof.paymentSessionId,{})
        if (!captured?.id) throw Error("Payment authorization missing")
        if (!captured.captured_at) await payment.capturePayment({payment_id:captured.id})
        const completed = await completeCartWithCompensation(container,database,proof.cartId,captured.id)
        const orderId = completed.result?.id
        if (!orderId) throw Error("Completion returned no Order")
        await database.raw("UPDATE reconciliation_checkout_receipt SET state='completed',order_id=?,last_code=NULL,updated_at=now() WHERE stripe_session_id=?", [orderId,sessionId])
        return orderId
      } catch (error) {
        const code = /^[A-Z0-9_]{2,64}$/.test(error?.code || "") ? error.code : "CHECKOUT_PROCESSING_FAILED"
        await database.raw("UPDATE reconciliation_checkout_receipt SET attempts=attempts+1,last_code=?,updated_at=now() WHERE stripe_session_id=?", [code,sessionId])
        throw error
      }
    }, { amount: Number(proof.session.amount), currency: proof.session.currency! })
  })
}

export async function processCheckoutEvent(container: any, stripe: Stripe, event: Stripe.Event, mapBilling: BillingMapper, providerPayload?: any) {
  if (event.livemode !== false || event.account) throw Object.assign(Error("Unsupported Stripe event scope"), { code: "CHECKOUT_EVENT_SCOPE_REFUSED" })
  if (!supported.has(event.type)) return
  const session = event.data.object as Stripe.Checkout.Session
  if (!["paid","no_payment_required"].includes(session.payment_status)) return
  await processCheckoutSession(container,stripe,session.id,mapBilling,session,providerPayload)
}
