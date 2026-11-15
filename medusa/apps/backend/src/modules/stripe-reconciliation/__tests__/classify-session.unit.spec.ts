import { classifySession } from "../classify-session"
import { type Charge, type Intent, type Read, type References, type Session } from "../stripe-reader"
const ok = <T>(value: T): Read<T> => ({ ok: true, value })
const unavailable = { ok: false, reason: "unavailable" } as const
const refs: References = { project: "MVDW", environment: "test", cart: "cart_1", collection: "paycol_1", payment_session: "paysess_1", expected_total: "1200" }
const s: Session = { id: "cs_1", created: 100, livemode: false, status: "complete", payment_status: "paid", mode: "payment", amount: 1200, currency: "eur", payment_intent_id: "pi_1", client_reference_id: "cart_1", references: refs }
const p: Intent = { id: "pi_1", livemode: false, status: "succeeded", amount: 1200, amount_received: 1200, currency: "eur", charge_id: "ch_1", references: refs }
const c: Charge = { id: "ch_1", livemode: false, status: "succeeded", paid: true, captured: true, amount: 1200, amount_captured: 1200, amount_refunded: 0, refunded: false, currency: "eur", payment_intent_id: "pi_1" }
const base = () => ({ account: ok("acct_123"), expected_account: "acct_123", expected_livemode: false, session: ok(s), intent: ok(p), charge: ok(c) })
describe("strict session classification", () => {
  it("requires receipt proof and never derives a success date from session creation or claims an absent order", () => {
    expect(classifySession(base())).toEqual({ financial_status: "succeeded", attribution: "candidate", evidence: "consistent", order_status: "not_checked", verified_success_at: null, success_source: null })
    expect(classifySession({ ...base(), intent: undefined, charge: undefined })).toMatchObject({ financial_status: "unknown", evidence: "insufficient", verified_success_at: null })
    expect(classifySession({ ...base(), charge: unavailable })).toMatchObject({ financial_status: "unknown", evidence: "insufficient" })
    expect(classifySession({ ...base(), intent: unavailable, charge: undefined })).toMatchObject({ financial_status: "unknown", evidence: "insufficient" })
    expect(classifySession({ ...base(), session: unavailable })).toMatchObject({ financial_status: "unknown", order_status: "not_checked" })
    expect(classifySession({ ...base(), account: unavailable })).toMatchObject({ financial_status: "unknown" })
  })
  it("separates historical orphan review from financial proof and checks declarations", () => {
    const missing = { project: null, environment: null, cart: null, collection: null, payment_session: null, expected_total: null }
    expect(classifySession({ ...base(), session: ok({ ...s, references: missing, client_reference_id: null }) })).toMatchObject({ financial_status: "succeeded", attribution: "review", order_status: "not_checked" })
    for (const patch of [{ project: "OTHER" }, { environment: "production" }, { cart: "cart_other" }, { expected_total: "100" }]) {
      expect(classifySession({ ...base(), session: ok({ ...s, references: { ...refs, ...patch } }) })).toMatchObject({ financial_status: "unknown", evidence: "contradictory", attribution: "review" })
    }
    expect(classifySession({ ...base(), expected_account: "acct_other" }).evidence).toBe("contradictory")
    expect(classifySession({ ...base(), expected_livemode: true }).evidence).toBe("contradictory")
    expect(classifySession({ ...base(), intent: ok({ ...p, livemode: true }) }).evidence).toBe("contradictory")
    expect(classifySession({ ...base(), intent: ok({ ...p, references: { ...refs, cart: "cart_other" } }) }).evidence).toBe("contradictory")
  })
  it("distinguishes unpaid, asynchronous, expired, failed and no-payment sessions", () => {
    const unpaid = { ...s, payment_status: "unpaid", status: "open" }
    const pendingIntent = { ...p, status: "processing", amount_received: 0, charge_id: null }
    const input = { ...base(), session: ok(unpaid), intent: undefined, charge: undefined }
    expect(classifySession(input).financial_status).toBe("unpaid")
    expect(classifySession({ ...input, session: ok({ ...unpaid, status: "complete" }), intent: ok(pendingIntent) }).financial_status).toBe("pending")
    expect(classifySession({ ...input, session: ok({ ...unpaid, status: "expired" }) }).financial_status).toBe("expired")
    expect(classifySession({ ...input, intent: ok({ ...pendingIntent, status: "requires_payment_method" }) }).financial_status).toBe("failed")
    expect(classifySession({ ...input, session: ok({ ...unpaid, payment_status: "no_payment_required" }) }).financial_status).toBe("no_payment_required")
    expect(classifySession({ ...base(), session: ok({ ...s, payment_status: "unpaid" }) }).evidence).toBe("contradictory")
  })
  it("checks capture, refunds, amounts, currencies and relationships", () => {
    expect(classifySession({ ...base(), charge: ok({ ...c, amount_refunded: 300 }) }).financial_status).toBe("partially_refunded")
    expect(classifySession({ ...base(), charge: ok({ ...c, amount_refunded: 1200, refunded: true }) }).financial_status).toBe("refunded")
    for (const charge of [{ ...c, currency: "usd" }, { ...c, amount: 1300 }, { ...c, amount_captured: 0 }, { ...c, payment_intent_id: "pi_other" }, { ...c, amount_refunded: 1300 }, { ...c, refunded: true }]) {
      expect(classifySession({ ...base(), charge: ok(charge) })).toMatchObject({ financial_status: "unknown", evidence: "contradictory" })
    }
    expect(classifySession({ ...base(), intent: ok({ ...p, amount: 1100 }) }).evidence).toBe("contradictory")
    expect(classifySession({ ...base(), intent: ok({ ...p, status: "processing" }) }).financial_status).toBe("unknown")
  })
})
