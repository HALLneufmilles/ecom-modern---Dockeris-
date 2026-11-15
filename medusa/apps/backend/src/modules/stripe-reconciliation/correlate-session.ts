import { classifySession, type Classification } from "./classify-session"
import type { Cart, CartCollection, Collection, Order, OrderLink, PaymentSession, Reading } from "./medusa-reader"
import type { References } from "./stripe-reader"

type StripeInput = Parameters<typeof classifySession>[0]
export type MedusaEvidence = {
  sessions: Reading<PaymentSession>; collection: Reading<Collection>; cart: Reading<Cart>
  cart_collections: Reading<CartCollection>; cart_orders: Reading<OrderLink>; collection_orders: Reading<OrderLink>
  order?: Reading<Order>
}
type Status = "known_order" | "verified_absent_order" | "uncertain" | "incomplete"
export type Correlation = {
  status: Status; reason: string; financial: Classification
  stripe_environment: "verified" | "declarative" | "unverified"
  attribution: "proven" | "uncertain"; order_id: string | null
  // Scope and completion are retained even on uncertainty/failure.
  readings: { name: string; scope: Reading<unknown>["scope"]; state: "complete" | "incomplete"; pages: number; count: number | null; reason: string | null }[]
}
const zero = new Set("bif clp djf gnf jpy kmf krw mga pyg rwf ugx vnd vuv xaf xof xpf".split(" "))
const three = new Set("bhd jod kwd omr tnd".split(" "))
// Conservative explicit currency support. Unknown exponent => no proof.
const two = new Set("eur usd gbp cad aud chf nzd sek nok dkk pln czk huf ron bgn brl mxn sgd hkd inr zar aed sar ils try cny".split(" "))
function minor(amount: string, currency: string): number | null {
  const exponent = zero.has(currency) ? 0 : three.has(currency) ? 3 : two.has(currency) ? 2 : null
  if (exponent === null || !/^(0|[1-9]\d*)(\.\d+)?$/.test(amount)) return null
  const [whole, fraction = ""] = amount.split(".")
  if (/[1-9]/.test(fraction.slice(exponent))) return null
  const n = Number(whole + fraction.slice(0, exponent).padEnd(exponent, "0"))
  return Number.isSafeInteger(n) ? n : null
}
const scopeIs = (r: Reading<unknown>, entity: string, filters: Record<string, string>) => r.scope.entity === entity && r.scope.with_deleted === true && Object.keys(filters).length === Object.keys(r.scope.filters).length && Object.entries(filters).every(([k, v]) => r.scope.filters[k] === v)
export { minor as paymentAmountMinor }
const consistent = (refs: References, expected: References) => (Object.keys(refs) as (keyof References)[]).every(k => refs[k] == null || refs[k] === expected[k])

// No IO, clocks, grace decisions or dossier transitions. R2 is evaluated here,
// rather than trusting a caller-supplied classification of a different Session.
export function correlateSession(stripe: StripeInput, medusa?: MedusaEvidence): Correlation {
  const financial = classifySession(stripe)
  const environment = stripe.account.ok && stripe.session.ok && stripe.account.value === stripe.expected_account && /^acct_[A-Za-z0-9]+$/.test(stripe.account.value) && stripe.session.value.livemode === stripe.expected_livemode
    ? "verified" : stripe.session.ok && stripe.session.value.references.environment ? "declarative" : "unverified"
  const readings = medusa ? Object.entries(medusa).filter(([, r]) => r !== undefined).map(([name, r]) => ({ name, scope: r!.scope, state: r!.state, pages: r!.pages, count: r!.state === "complete" ? r!.count : null, reason: r!.state === "incomplete" ? r!.reason : null })) : []
  const result = (status: Status, reason: string, proven = false, order_id: string | null = null): Correlation => ({ status, reason, financial, stripe_environment: environment, attribution: proven ? "proven" : "uncertain", order_id, readings })
  if (!stripe.session.ok || !stripe.account.ok) return result("incomplete", "stripe_read_unavailable")
  if (financial.evidence === "contradictory" || environment !== "verified") return result("uncertain", "stripe_contradiction")
  if (financial.evidence !== "consistent") return result("incomplete", "stripe_proof_incomplete")
  const s = stripe.session.value
  const r = s.references
  if (financial.attribution !== "candidate" || !r.cart || !r.collection || !r.payment_session) return result("uncertain", "missing_attribution_metadata")
  if (!medusa) return result("incomplete", "medusa_not_read")
  const m = medusa
  if (Object.values(m).some(v => v && v.state !== "complete")) return result("incomplete", "medusa_read_incomplete")
  if (Object.values(m).some(v => v && v.state === "complete" && (!Number.isSafeInteger(v.count) || v.count !== v.rows.length || !Number.isSafeInteger(v.pages) || v.pages < 1 || new Set(v.rows.map(row => row.id)).size !== v.rows.length))) return result("incomplete", "invalid_completeness_evidence")
  // Sessions may come from a full inventory or a compatible narrowed scope.
  if (m.sessions.scope.entity !== "payment_session" || !m.sessions.scope.with_deleted || Object.entries(m.sessions.scope.filters).some(([k, v]) => v !== ({ id: r.payment_session, payment_collection_id: r.collection, provider_id: "pp_stripe-checkout_stripe-checkout" } as Record<string, string>)[k]) ||
    !scopeIs(m.collection, "payment_collection", { id: r.collection }) || !scopeIs(m.cart, "cart", { id: r.cart }) || !scopeIs(m.cart_collections, "cart_payment_collection", { payment_collection_id: r.collection }) || !scopeIs(m.cart_orders, "order_cart", { cart_id: r.cart }) || !scopeIs(m.collection_orders, "order_payment_collection", { payment_collection_id: r.collection })) return result("incomplete", "wrong_read_scope")
  const sessions = m.sessions.rows.filter(p => p.id === r.payment_session)
  const reverse = m.sessions.rows.filter(p => p.stripe_session_id === s.id)
  if (sessions.length !== 1 || reverse.length > 1 || m.collection.rows.length !== 1 || m.cart.rows.length !== 1 || m.cart_collections.rows.length !== 1) return result("uncertain", "missing_or_ambiguous_resources")
  const p = sessions[0], collection = m.collection.rows[0], cart = m.cart.rows[0], link = m.cart_collections.rows[0]
  if (p.collection_id !== r.collection || p.provider_id !== "pp_stripe-checkout_stripe-checkout" || collection.id !== r.collection || cart.id !== r.cart || link.cart_id !== r.cart || link.collection_id !== r.collection ||
    (p.stripe_session_id && p.stripe_session_id !== s.id) || (p.stripe_intent_id && p.stripe_intent_id !== s.payment_intent_id) || (p.data_cart_id && p.data_cart_id !== r.cart) || (p.data_collection_id && p.data_collection_id !== r.collection) || (p.data_session_id && p.data_session_id !== r.payment_session) ||
    ![p.references, collection.references, cart.references].every(ref => consistent(ref, r))) return result("uncertain", "medusa_contradiction")
  // A missing reverse Stripe link cannot be replaced by project metadata.
  if (!p.stripe_session_id) return result("uncertain", "missing_reverse_stripe_link")
  if (!s.currency || !Number.isSafeInteger(s.amount) || s.amount === null || s.amount < 0) return result("incomplete", "stripe_money_incomplete")
  if ([p.currency, collection.currency, cart.currency].some(c => c !== s.currency)) return result("uncertain", "currency_mismatch")
  const amounts = [minor(p.amount, p.currency), minor(collection.amount, collection.currency)]
  if (amounts.some(a => a === null)) return result("incomplete", "unsupported_or_imprecise_money")
  if (amounts.some(a => a !== s.amount)) return result("uncertain", "amount_mismatch")
  if (m.cart_orders.rows.some(o => o.cart_id !== r.cart) || m.collection_orders.rows.some(o => o.collection_id !== r.collection)) return result("uncertain", "order_link_contradiction")
  const cartOrders = m.cart_orders.rows, collectionOrders = m.collection_orders.rows
  if (cartOrders.length > 1 || collectionOrders.length > 1) return result("uncertain", "ambiguous_orders")
  if (cartOrders.length === 1) {
    const id = cartOrders[0].order_id
    if (collectionOrders.length && collectionOrders[0].order_id !== id) return result("uncertain", "order_link_contradiction")
    if (!m.order || !scopeIs(m.order, "order", { id }) || m.order.rows.length !== 1) return result("incomplete", "linked_order_not_read", true)
    if (m.order.rows[0].id !== id || m.order.rows[0].currency !== s.currency) return result("uncertain", "order_contradiction")
    return result("known_order", "cart_order_proven", true, id)
  }
  if (collectionOrders.length || cart.completed || m.order?.rows.length) return result("incomplete", "order_paths_disagree", true)
  // Exact Cart and Collection scopes are complete, both Order link sets empty,
  // and attribution is proven in both directions. This is NOT a paid/no-order
  // decision: financial status and future grace policy remain separate.
  return result("verified_absent_order", "no_order_links_for_proven_cart_and_collection", true)
}
