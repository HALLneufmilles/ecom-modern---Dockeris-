import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { withCartLock } from "./cart-lock"
import { checkoutProtectionEnabled } from "./checkout-protection"
import { paymentAmountMinor } from "./correlate-session"

function refuse(code: string): never {
  throw Object.assign(new MedusaError(MedusaError.Types.CONFLICT, code), { code })
}

// A compensated attempt remains an immutable financial history. Only its active
// Cart link is retired; Payments, refunds, sessions and receipts are never moved.
async function collectionHasCompensation(database: any, collectionId: string) {
  return (await database.raw(
    `SELECT o.operation_id FROM reconciliation_refund_operation o JOIN payment p ON p.id=o.payment_id
     WHERE p.payment_collection_id=? AND o.operation_id='cart_compensation_' || p.id`, [collectionId]
  )).rows.length > 0
}

async function retireCompensatedCollection(container: any, cartId: string) {
  const database = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const links = (await database.raw(
    `SELECT cp.payment_collection_id FROM cart_payment_collection cp JOIN cart c ON c.id=cp.cart_id
     WHERE cp.cart_id=? AND cp.deleted_at IS NULL AND c.deleted_at IS NULL AND c.completed_at IS NULL`, [cartId]
  )).rows
  if (links.length > 1) refuse("CHECKOUT_ASSOCIATION_UNCERTAIN")
  if (!links.length) return
  const collectionId = links[0].payment_collection_id
  if (!await collectionHasCompensation(database, collectionId)) return
  const orders = (await database.raw(
    `SELECT order_id FROM order_cart WHERE cart_id=?
     UNION ALL SELECT order_id FROM order_payment_collection WHERE payment_collection_id=?`, [cartId, collectionId]
  )).rows
  if (orders.length) refuse("CHECKOUT_COLLECTION_REVIEW_REQUIRED")
  const payments = (await database.raw(
    `SELECT p.id,p.amount::text,p.currency_code,p.deleted_at,p.captured_at,p.canceled_at,
       o.state operation_state,o.amount::text operation_amount,o.provider_refund_id,
       e.stripe_status,e.stripe_refund_id,e.amount_minor::text,e.currency,
       r.state receipt_state,r.cart_id,r.payment_collection_id,r.order_id,
       (SELECT COALESCE(sum(c.amount),0)::text FROM capture c WHERE c.payment_id=p.id AND c.deleted_at IS NULL) captured,
       (SELECT COALESCE(sum(f.amount),0)::text FROM refund f WHERE f.payment_id=p.id AND f.deleted_at IS NULL) refunded,
       (SELECT count(*)::int FROM refund f WHERE f.id=o.provider_refund_id AND f.payment_id=p.id AND f.deleted_at IS NULL) native_refunds
     FROM payment p LEFT JOIN reconciliation_refund_operation o ON o.operation_id='cart_compensation_' || p.id
     LEFT JOIN reconciliation_stripe_refund e ON e.operation_id=o.operation_id
     LEFT JOIN reconciliation_checkout_receipt r ON r.payment_session_id=p.payment_session_id
     WHERE p.payment_collection_id=?`, [collectionId]
  )).rows
  if (!payments.length || new Set(payments.map(p => p.id)).size !== payments.length) refuse("CHECKOUT_COLLECTION_REVIEW_REQUIRED")
  for (const p of payments) {
    if (p.operation_state !== "completed" || p.receipt_state !== "compensated") refuse("PAYMENT_COMPENSATION_PENDING")
    const minor = paymentAmountMinor(p.amount, p.currency_code)
    if (!minor || p.deleted_at || !p.captured_at || p.canceled_at || p.stripe_status !== "succeeded" || !p.stripe_refund_id ||
        p.native_refunds !== 1 || p.cart_id !== cartId || p.payment_collection_id !== collectionId || p.order_id ||
        p.currency !== p.currency_code || String(minor) !== p.amount_minor ||
        [p.operation_amount,p.captured,p.refunded].some(value => paymentAmountMinor(value,p.currency_code) !== minor)) {
      refuse("CHECKOUT_COLLECTION_REVIEW_REQUIRED")
    }
  }
  // Do not silently abandon an unrelated or recreated Checkout Session.
  const sessions = (await database.raw(
    `SELECT s.id FROM payment_session s WHERE s.payment_collection_id=? AND s.deleted_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM payment p WHERE p.payment_session_id=s.id)`, [collectionId]
  )).rows
  if (sessions.length) refuse("CHECKOUT_COLLECTION_REVIEW_REQUIRED")
  await container.resolve(ContainerRegistrationKeys.LINK).dismiss({
    [Modules.CART]: {cart_id:cartId}, [Modules.PAYMENT]: {payment_collection_id:collectionId},
  })
  // If the process stops now, the historical link is retained (soft-deleted).
  // The next request uses the native create-for-Cart workflow. Never restore a
  // compensated collection as a fallback, and never recreate a Stripe payment here.
}

export async function createCartCollection(req: any, res: any) {
  const native = require("@medusajs/medusa/api/store/payment-collections/route")
  if (!checkoutProtectionEnabled()) return native.POST(req,res)
  const database = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  return withCartLock(database,req.body.cart_id,async () => {
    await retireCompensatedCollection(req.scope,req.body.cart_id)
    return native.POST(req,res)
  })
}

export async function createCartPaymentSession(req: any, res: any) {
  const native = require("@medusajs/medusa/api/store/payment-collections/[id]/payment-sessions/route")
  if (!checkoutProtectionEnabled()) return native.POST(req,res)
  const database = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const find = async () => (await database.raw(
    "SELECT cart_id FROM cart_payment_collection WHERE payment_collection_id=? AND deleted_at IS NULL", [req.params.id]
  )).rows
  const links = await find()
  if (links.length !== 1) refuse("CHECKOUT_ASSOCIATION_UNCERTAIN")
  return withCartLock(database,links[0].cart_id,async () => {
    const active = await find()
    if (active.length !== 1 || active[0].cart_id !== links[0].cart_id) refuse("CHECKOUT_ASSOCIATION_UNCERTAIN")
    if (await collectionHasCompensation(database,req.params.id)) refuse("PAYMENT_COLLECTION_RETIRED")
    return native.POST(req,res)
  })
}
