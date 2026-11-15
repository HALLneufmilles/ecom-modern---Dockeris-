import type Stripe from "stripe"
import { StripeReader } from "./stripe-reader"
import { MedusaReader } from "./medusa-reader"
import { correlateSession } from "./correlate-session"

function refuse(code: string): never {
  throw Object.assign(new Error(code), { code })
}

// Read-only proof. No caller-supplied amount or Cart ID authorizes a mutation.
export async function verifyCheckoutConfirmation(query: any, stripe: Stripe, sessionId: string, signed?: Stripe.Checkout.Session) {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) refuse("CHECKOUT_SESSION_INVALID")
  const reader = new StripeReader(stripe)
  const account = await reader.account()
  const session = await reader.session(sessionId)
  if (!account.ok || !session.ok) refuse("CHECKOUT_SOURCE_UNAVAILABLE")
  const value = session.value
  if (value.livemode) refuse("CHECKOUT_LIVE_MODE_REFUSED")
  const refs = value.references
  if (signed && (signed.id !== value.id || signed.livemode !== false ||
      signed.amount_total !== value.amount || signed.currency !== value.currency ||
      signed.client_reference_id !== value.client_reference_id ||
      signed.metadata?.medusa_cart_id !== refs.cart ||
      signed.metadata?.medusa_payment_collection_id !== refs.collection ||
      signed.metadata?.medusa_payment_session_id !== refs.payment_session ||
      signed.metadata?.medusa_expected_total !== refs.expected_total)) refuse("CHECKOUT_EVENT_CONFLICT")
  if (!refs.cart || !refs.collection || !refs.payment_session) refuse("CHECKOUT_ASSOCIATION_UNCERTAIN")
  const intent = value.payment_intent_id ? await reader.intent(value.payment_intent_id) : undefined
  const charge = intent?.ok && intent.value.charge_id ? await reader.charge(intent.value.charge_id) : undefined
  const medusa = new MedusaReader(query)
  const [sessions, collection, cart, cart_collections, cart_orders, collection_orders] = await Promise.all([
    medusa.paymentSessions({ id: refs.payment_session }),
    medusa.collections(refs.collection), medusa.carts(refs.cart),
    medusa.cartCollections(refs.collection), medusa.cartOrders(refs.cart), medusa.collectionOrders(refs.collection),
  ])
  const evidence: Parameters<typeof correlateSession>[1] = {
    sessions, collection, cart, cart_collections, cart_orders, collection_orders,
  }
  if (cart_orders.state === "complete" && cart_orders.rows.length === 1) {
    evidence.order = await medusa.orders(cart_orders.rows[0].order_id)
  }
  const proof = correlateSession({
    account, expected_account: account.value, expected_livemode: false, session, intent, charge,
  }, evidence)
  if (proof.attribution !== "proven" || !["known_order", "verified_absent_order"].includes(proof.status) ||
      !["succeeded", "no_payment_required", "refunded", "partially_refunded"].includes(proof.financial.financial_status) ||
      proof.financial.evidence !== "consistent") refuse("CHECKOUT_PROOF_INCOMPLETE")
  return { session: value, accountId: account.value, cartId: refs.cart, collectionId: refs.collection,
    paymentSessionId: refs.payment_session, orderId: proof.order_id, financialStatus: proof.financial.financial_status }
}
