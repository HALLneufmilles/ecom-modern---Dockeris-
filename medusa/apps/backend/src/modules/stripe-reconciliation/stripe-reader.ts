import Stripe from "stripe"

// The injected client must use the same account scope for every call. No request
// options or connected-account overrides are accepted by this reader.
type Client = Pick<Stripe, "accounts" | "checkout" | "paymentIntents" | "charges">
export type Read<T> = { ok: true; value: T } | { ok: false; reason: "unavailable" | "invalid_response" }
export type References = { project: string | null; environment: string | null; cart: string | null; collection: string | null; payment_session: string | null; expected_total: string | null }
export type Session = { id: string; created: number; livemode: boolean; status: string | null; payment_status: string; mode: string; amount: number | null; currency: string | null; payment_intent_id: string | null; client_reference_id: string | null; references: References }
export type Intent = { id: string; livemode: boolean; status: string; amount: number; amount_received: number; currency: string; charge_id: string | null; references: References }
export type Charge = { id: string; livemode: boolean; status: string; paid: boolean; captured: boolean; amount: number; amount_captured: number; amount_refunded: number; refunded: boolean; currency: string; payment_intent_id: string | null }
const id = (value: string | { id: string } | null): string | null => typeof value === "string" ? value : value?.id ?? null
// Only known, bounded metadata values are retained; arbitrary metadata is discarded.
const field = (value: string | undefined): string | null => value && /^[A-Za-z0-9_-]{1,200}$/.test(value) ? value : null
const refs = (m: Stripe.Metadata | null): References => ({ project: field(m?.mvdw_project), environment: field(m?.mvdw_stripe_environment), cart: field(m?.medusa_cart_id), collection: field(m?.medusa_payment_collection_id), payment_session: field(m?.medusa_payment_session_id), expected_total: field(m?.medusa_expected_total) })
const currency = (v: string | null): string | null => v?.toLowerCase() ?? null
const session = (s: Stripe.Checkout.Session): Session => ({ id: s.id, created: s.created, livemode: s.livemode, status: s.status, payment_status: s.payment_status, mode: s.mode, amount: s.amount_total, currency: currency(s.currency), payment_intent_id: id(s.payment_intent), client_reference_id: field(s.client_reference_id ?? undefined), references: refs(s.metadata) })
const intent = (p: Stripe.PaymentIntent): Intent => ({ id: p.id, livemode: p.livemode, status: p.status, amount: p.amount, amount_received: p.amount_received, currency: p.currency.toLowerCase(), charge_id: id(p.latest_charge), references: refs(p.metadata) })
const charge = (c: Stripe.Charge): Charge => ({ id: c.id, livemode: c.livemode, status: c.status, paid: c.paid, captured: c.captured, amount: c.amount, amount_captured: c.amount_captured, amount_refunded: c.amount_refunded, refunded: c.refunded, currency: c.currency.toLowerCase(), payment_intent_id: id(c.payment_intent) })
const unavailable = { ok: false, reason: "unavailable" } as const
const invalid = { ok: false, reason: "invalid_response" } as const

export class StripeReader {
  constructor(private readonly client: Client) {}
  async account(): Promise<Read<string>> {
    try { const a = await this.client.accounts.retrieve(); return /^acct_[A-Za-z0-9]+$/.test(a.id) ? { ok: true, value: a.id } : invalid } catch { return unavailable }
  }
  async listSessions(start: number, end: number, limit: number, startingAfter?: string): Promise<Read<{ sessions: Session[]; has_more: boolean; next: string | null }>> {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || !Number.isInteger(limit) || limit < 1 || limit > 100 || (startingAfter !== undefined && !/^cs_[A-Za-z0-9_]+$/.test(startingAfter))) return invalid
    try {
      const page = await this.client.checkout.sessions.list({ created: { gte: start, lt: end }, limit, ...(startingAfter ? { starting_after: startingAfter } : {}) })
      if ((page.has_more && !page.data.length) || page.data.some(s => s.created < start || s.created >= end)) return invalid
      return { ok: true, value: { sessions: page.data.map(session), has_more: page.has_more, next: page.has_more ? page.data[page.data.length - 1].id : null } }
    } catch { return unavailable }
  }
  async session(sessionId: string): Promise<Read<Session>> {
    try { const s = await this.client.checkout.sessions.retrieve(sessionId); return s.id === sessionId ? { ok: true, value: session(s) } : invalid } catch { return unavailable }
  }
  async intent(intentId: string): Promise<Read<Intent>> {
    try { const p = await this.client.paymentIntents.retrieve(intentId); return p.id === intentId ? { ok: true, value: intent(p) } : invalid } catch { return unavailable }
  }
  async charge(chargeId: string): Promise<Read<Charge>> {
    try { const c = await this.client.charges.retrieve(chargeId); return c.id === chargeId ? { ok: true, value: charge(c) } : invalid } catch { return unavailable }
  }
}
