import { StripeReader } from "./stripe-reader"
import { classifySession } from "./classify-session"
import { paymentAmountMinor } from "./correlate-session"

// A terminal historical notification must never be attributed to a later Order
// on the same Cart. This acknowledgement performs reads only; no financial or
// receipt transition is permitted through this path.
export async function acknowledgeRetiredCompensation(database: any, stripe: any, sessionId: string, signed: any) {
  if (!signed) return false
  const rows = (await database.raw(
    `SELECT r.*,p.amount::text payment_amount,p.currency_code,p.id payment_id,
       e.payment_intent_id,e.amount_minor::text refund_minor,e.currency refund_currency,
       (SELECT COALESCE(sum(f.amount),0)::text FROM refund f WHERE f.payment_id=p.id AND f.deleted_at IS NULL) refunded
     FROM reconciliation_checkout_receipt r
     JOIN payment p ON p.payment_session_id=r.payment_session_id AND p.payment_collection_id=r.payment_collection_id AND p.deleted_at IS NULL
     JOIN reconciliation_refund_operation o ON o.operation_id='cart_compensation_' || p.id AND o.state='completed'
     JOIN reconciliation_stripe_refund e ON e.operation_id=o.operation_id AND e.stripe_status='succeeded' AND e.stripe_refund_id IS NOT NULL
     JOIN refund f ON f.id=o.provider_refund_id AND f.payment_id=p.id AND f.deleted_at IS NULL
     JOIN cart_payment_collection cp ON cp.cart_id=r.cart_id AND cp.payment_collection_id=r.payment_collection_id AND cp.deleted_at IS NOT NULL
     WHERE r.stripe_session_id=? AND r.state='compensated' AND r.order_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM order_payment_collection oc WHERE oc.payment_collection_id=r.payment_collection_id)`, [sessionId]
  )).rows
  if (rows.length !== 1) return false
  const receipt = rows[0]
  const reader = new StripeReader(stripe)
  const account = await reader.account(), session = await reader.session(sessionId)
  if (!account.ok || !session.ok) return false
  const value = session.value, refs = value.references
  if (account.value !== receipt.stripe_account_id || value.livemode !== false ||
      refs.cart !== receipt.cart_id || refs.collection !== receipt.payment_collection_id ||
      refs.payment_session !== receipt.payment_session_id || String(value.amount) !== String(receipt.amount_minor) ||
      value.currency !== receipt.currency || value.payment_intent_id !== receipt.payment_intent_id ||
      receipt.currency_code !== receipt.currency || receipt.refund_currency !== receipt.currency ||
      receipt.refund_minor !== String(receipt.amount_minor) ||
      [receipt.payment_amount,receipt.refunded].some(amount => paymentAmountMinor(amount,receipt.currency) !== value.amount) ||
      signed.id !== value.id || signed.livemode !== false || signed.amount_total !== value.amount || signed.currency !== value.currency ||
      signed.client_reference_id !== value.client_reference_id ||
      signed.metadata?.medusa_cart_id !== refs.cart || signed.metadata?.medusa_payment_collection_id !== refs.collection ||
      signed.metadata?.medusa_payment_session_id !== refs.payment_session || signed.metadata?.medusa_expected_total !== refs.expected_total) return false
  const intent = await reader.intent(value.payment_intent_id!)
  const charge = intent.ok && intent.value.charge_id ? await reader.charge(intent.value.charge_id) : undefined
  const financial = classifySession({account,expected_account:account.value,expected_livemode:false,session,intent,charge})
  return financial.evidence === "consistent" && financial.attribution === "candidate" && financial.financial_status === "refunded"
}
