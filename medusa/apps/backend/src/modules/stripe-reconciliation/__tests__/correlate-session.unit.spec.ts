import { correlateSession, type MedusaEvidence } from "../correlate-session"
import type { Reading } from "../medusa-reader"
import type { Charge, Intent, Read, References, Session } from "../stripe-reader"

const ok = <T>(value: T): Read<T> => ({ ok: true, value })
const refs: References = { project: "MVDW", environment: "test", cart: "cart_1", collection: "paycol_1", payment_session: "ps_1", expected_total: "1200" }
const empty: References = { project: null, environment: null, cart: null, collection: null, payment_session: null, expected_total: null }
const session: Session = { id: "cs_1", created: 1, livemode: false, status: "complete", payment_status: "paid", mode: "payment", amount: 1200, currency: "eur", payment_intent_id: "pi_1", client_reference_id: "cart_1", references: refs }
const intent: Intent = { id: "pi_1", livemode: false, status: "succeeded", amount: 1200, amount_received: 1200, currency: "eur", charge_id: "ch_1", references: refs }
const charge: Charge = { id: "ch_1", livemode: false, status: "succeeded", paid: true, captured: true, amount: 1200, amount_captured: 1200, amount_refunded: 0, refunded: false, currency: "eur", payment_intent_id: "pi_1" }
const stripe = () => ({ account: ok("acct_1"), expected_account: "acct_1", expected_livemode: false, session: ok(session), intent: ok(intent), charge: ok(charge) })
const read = <T>(entity: string, filters: Record<string, string>, rows: T[]): Reading<T> => ({ scope: { entity, filters, with_deleted: true }, state: "complete", rows, count: rows.length, pages: 1 })
const evidence = (): MedusaEvidence => ({
  sessions: read("payment_session", {}, [{ id: "ps_1", amount: "12", currency: "eur", collection_id: "paycol_1", provider_id: "pp_stripe-checkout_stripe-checkout", stripe_session_id: "cs_1", stripe_intent_id: "pi_1", data_cart_id: "cart_1", data_collection_id: "paycol_1", data_session_id: "ps_1", references: empty }]),
  collection: read("payment_collection", { id: "paycol_1" }, [{ id: "paycol_1", amount: "12.00", currency: "eur", references: empty }]),
  cart: read("cart", { id: "cart_1" }, [{ id: "cart_1", currency: "eur", completed: false, references: empty }]),
  cart_collections: read("cart_payment_collection", { payment_collection_id: "paycol_1" }, [{ id: "link_1", cart_id: "cart_1", collection_id: "paycol_1" }]),
  cart_orders: read("order_cart", { cart_id: "cart_1" }, []),
  collection_orders: read("order_payment_collection", { payment_collection_id: "paycol_1" }, []),
})
const withOrder = () => {
  const m = evidence()
  m.cart_orders = read("order_cart", { cart_id: "cart_1" }, [{ id: "oc_1", cart_id: "cart_1", order_id: "order_1" }])
  m.collection_orders = read("order_payment_collection", { payment_collection_id: "paycol_1" }, [{ id: "op_1", collection_id: "paycol_1", order_id: "order_1" }])
  m.order = read("order", { id: "order_1" }, [{ id: "order_1", currency: "eur" }])
  return m
}
const recount = (m: MedusaEvidence) => {
  for (const r of Object.values(m)) if (r?.state === "complete") r.count = r.rows.length
}

describe("pure Stripe–Medusa correlation", () => {
  it("proves a known Order using real links and a readable Order", () => {
    const s = stripe(), m = withOrder(), before = JSON.stringify([s, m])
    expect(correlateSession(s, m)).toMatchObject({ status: "known_order", order_id: "order_1", attribution: "proven", stripe_environment: "verified", financial: { financial_status: "succeeded" } })
    expect(JSON.stringify([s, m])).toBe(before)
  })
  it("proves only scoped absence after all successful complete reads, never a grace or dossier decision", () => {
    const r = correlateSession(stripe(), evidence())
    expect(r).toMatchObject({ status: "verified_absent_order", attribution: "proven", order_id: null })
    expect(r.readings).toHaveLength(6)
    expect(r.readings.every(r => r.state === "complete" && r.scope.with_deleted)).toBe(true)
    expect(r.financial.verified_success_at).toBeNull()
    expect(r).not.toHaveProperty("case_status")
  })
  it("keeps absent-Order evidence separate from financial success", () => {
    const s = { ...stripe(), session: ok({ ...session, payment_status: "unpaid", status: "open" }), intent: undefined, charge: undefined }
    expect(correlateSession(s, evidence())).toMatchObject({ status: "verified_absent_order", financial: { financial_status: "unpaid" } })
  })
  it("keeps historical sessions without attribution markers and project-only markers under review", () => {
    for (const references of [empty, { ...empty, project: "MVDW" }, { ...refs, payment_session: null }]) {
      expect(correlateSession({ ...stripe(), session: ok({ ...session, references }) }, evidence())).toMatchObject({ status: "uncertain", attribution: "uncertain" })
    }
  })
  it("never converts missing/inaccessible Stripe or Medusa proof to absence", () => {
    expect(correlateSession(stripe())).toMatchObject({ status: "incomplete" })
    expect(correlateSession({ ...stripe(), charge: undefined }, evidence())).toMatchObject({ status: "incomplete" })
    expect(correlateSession({ ...stripe(), account: { ok: false, reason: "unavailable" } }, evidence())).toMatchObject({ status: "incomplete", stripe_environment: "declarative" })
    for (const key of Object.keys(evidence()) as (keyof MedusaEvidence)[]) {
      const m = evidence()
      const previous = m[key]!
      Object.assign(m, { [key]: { ...previous, state: "incomplete", reason: "unavailable" } })
      expect(correlateSession(stripe(), m).status).toBe("incomplete")
    }
  })
  it("rejects wrong verified account/mode and declarative environment contradictions", () => {
    expect(correlateSession({ ...stripe(), expected_account: "acct_other" }, evidence()).status).toBe("uncertain")
    expect(correlateSession({ ...stripe(), expected_livemode: true }, evidence()).stripe_environment).toBe("declarative")
    expect(correlateSession({ ...stripe(), session: ok({ ...session, references: { ...refs, environment: "production" } }) }, evidence()).status).toBe("uncertain")
  })
  it("rejects orphan, wrong Cart/Session/Collection/provider and contradictory Medusa metadata", () => {
    const changes: ((m: MedusaEvidence) => void)[] = [
      m => { m.sessions.rows = [] },
      m => { m.cart.rows = [] },
      m => { m.collection.rows = [] },
      m => { m.cart_collections.rows = [] },
      m => { m.sessions.rows[0].id = "ps_wrong" },
      m => { m.sessions.rows[0].collection_id = "paycol_wrong" },
      m => { m.sessions.rows[0].provider_id = "pp_other" },
      m => { m.sessions.rows[0].stripe_session_id = "cs_wrong" },
      m => { m.sessions.rows[0].stripe_session_id = null },
      m => { m.sessions.rows[0].stripe_intent_id = "pi_wrong" },
      m => { m.sessions.rows[0].data_cart_id = "cart_wrong" },
      m => { m.sessions.rows[0].data_session_id = "ps_wrong" },
      m => { m.sessions.rows[0].data_collection_id = "paycol_wrong" },
      m => { m.cart_collections.rows[0].cart_id = "cart_wrong" },
      m => { m.cart_collections.rows[0].collection_id = "paycol_wrong" },
      m => { m.cart.rows[0].references = { ...empty, payment_session: "ps_wrong" } },
      m => { m.collection.rows[0].references = { ...empty, environment: "production" } },
    ]
    for (const change of changes) {
      const m = evidence(); change(m)
      recount(m)
      expect(correlateSession(stripe(), m)).toMatchObject({ status: "uncertain", attribution: "uncertain" })
    }
  })
  it("checks both Medusa amounts in major units and all useful currency concordances", () => {
    for (const key of ["sessions", "collection"] as const) {
      const m = evidence(); m[key].rows[0].amount = "12.01"
      expect(correlateSession(stripe(), m)).toMatchObject({ status: "uncertain", reason: "amount_mismatch" })
      m[key].rows[0].amount = "12.001"
      expect(correlateSession(stripe(), m)).toMatchObject({ status: "incomplete", reason: "unsupported_or_imprecise_money" })
    }
    for (const key of ["sessions", "collection", "cart"] as const) {
      const m = evidence(); m[key].rows[0].currency = "usd"
      expect(correlateSession(stripe(), m)).toMatchObject({ status: "uncertain", reason: "currency_mismatch" })
    }
  })
  it("handles explicit zero/three-decimal currencies and keeps unknown exponents incomplete", () => {
    for (const [currency, amount, expected] of [["jpy", "1200", "verified_absent_order"], ["kwd", "1.2", "verified_absent_order"], ["zzz", "12", "incomplete"]]) {
      const m = evidence()
      m.sessions.rows[0].currency = currency; m.sessions.rows[0].amount = amount
      m.collection.rows[0].currency = currency; m.collection.rows[0].amount = amount
      m.cart.rows[0].currency = currency
      const s = { ...stripe(), session: ok({ ...session, currency }), intent: ok({ ...intent, currency }), charge: ok({ ...charge, currency }) }
      expect(correlateSession(s, m).status).toBe(expected)
    }
  })
  it("refuses wrong scopes, incomplete pagination and non-empty alternative Order paths", () => {
    const m = evidence(); m.cart_orders.scope.filters = { cart_id: "cart_other" }
    expect(correlateSession(stripe(), m)).toMatchObject({ status: "incomplete", reason: "wrong_read_scope" })
    const limited = evidence(); limited.sessions = { ...limited.sessions, state: "incomplete", reason: "pagination_limit" }
    expect(correlateSession(stripe(), limited).status).toBe("incomplete")
    const falseComplete = evidence(); falseComplete.cart_orders = { ...falseComplete.cart_orders, state: "complete", count: 1 }
    expect(correlateSession(stripe(), falseComplete)).toMatchObject({ status: "incomplete", reason: "invalid_completeness_evidence" })
    const narrowed = evidence(); narrowed.sessions.scope.filters = { provider_id: "pp_other" }
    expect(correlateSession(stripe(), narrowed).status).toBe("incomplete")
    const completed = evidence(); completed.cart.rows[0].completed = true
    expect(correlateSession(stripe(), completed).status).toBe("incomplete")
    const otherPath = evidence(); otherPath.collection_orders = withOrder().collection_orders
    expect(correlateSession(stripe(), otherPath).status).toBe("incomplete")
  })
  it("detects ambiguous Sessions, Cart links and Orders", () => {
    const m = evidence(); m.sessions.rows.push({ ...m.sessions.rows[0], id: "ps_2" })
    recount(m)
    expect(correlateSession(stripe(), m).status).toBe("uncertain")
    const links = evidence(); links.cart_collections.rows.push({ ...links.cart_collections.rows[0], id: "link_2" })
    recount(links)
    expect(correlateSession(stripe(), links).status).toBe("uncertain")
    const orders = withOrder(); orders.cart_orders.rows.push({ id: "oc_2", cart_id: "cart_1", order_id: "order_2" })
    recount(orders)
    expect(correlateSession(stripe(), orders).status).toBe("uncertain")
    const contradiction = withOrder(); contradiction.collection_orders.rows[0].order_id = "order_2"
    expect(correlateSession(stripe(), contradiction).status).toBe("uncertain")
  })
  it("keeps missing or unreadable linked Orders incomplete and rejects wrong Order identity/currency", () => {
    const m = withOrder(); delete m.order
    expect(correlateSession(stripe(), m).status).toBe("incomplete")
    m.order = read("order", { id: "order_1" }, [])
    expect(correlateSession(stripe(), m).status).toBe("incomplete")
    m.order = { ...m.order, state: "incomplete", reason: "unavailable" }
    expect(correlateSession(stripe(), m).status).toBe("incomplete")
    for (const order of [{ id: "order_wrong", currency: "eur" }, { id: "order_1", currency: "usd" }]) {
      m.order = read("order", { id: "order_1" }, [order])
      expect(correlateSession(stripe(), m).status).toBe("uncertain")
    }
  })
})
