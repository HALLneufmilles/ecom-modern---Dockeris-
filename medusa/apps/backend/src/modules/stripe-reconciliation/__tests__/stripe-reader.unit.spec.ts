import Stripe from "stripe"
import { StripeReader } from "../stripe-reader"

const session = (id: string, created: number) => ({ id, created, livemode: false, status: "complete", payment_status: "paid", mode: "payment", amount_total: 1200, currency: "EUR", payment_intent: "pi_1", client_reference_id: "cart_1", metadata: { medusa_cart_id: "cart_1", email: "private@example.test" }, customer_email: "private@example.test" })
const setup = () => {
  const client = { accounts: { retrieve: jest.fn().mockResolvedValue({ id: "acct_123" }) }, checkout: { sessions: { list: jest.fn(), retrieve: jest.fn() } }, paymentIntents: { retrieve: jest.fn() }, charges: { retrieve: jest.fn() } }
  return { client, reader: new StripeReader(client as unknown as Stripe) }
}
describe("read-only Stripe projection", () => {
  it("reads account and explicit half-open pages with a cursor and excludes private data", async () => {
    const { client, reader } = setup()
    client.checkout.sessions.list.mockResolvedValueOnce({ data: [session("cs_1", 100)], has_more: true }).mockResolvedValueOnce({ data: [session("cs_2", 199)], has_more: false })
    expect(await reader.account()).toEqual({ ok: true, value: "acct_123" })
    const first = await reader.listSessions(100, 200, 1)
    expect(first.ok && first.value.next).toBe("cs_1")
    expect(JSON.stringify(first)).not.toContain("private@example.test")
    expect(first.ok && first.value.sessions[0].currency).toBe("eur")
    expect((await reader.listSessions(100, 200, 1, "cs_1"))).toMatchObject({ ok: true, value: { next: null, has_more: false } })
    expect(client.checkout.sessions.list).toHaveBeenNthCalledWith(1, { created: { gte: 100, lt: 200 }, limit: 1 })
    expect(client.checkout.sessions.list).toHaveBeenNthCalledWith(2, { created: { gte: 100, lt: 200 }, limit: 1, starting_after: "cs_1" })
  })
  it("rejects invalid ranges and out-of-range or impossible pages", async () => {
    const { client, reader } = setup()
    expect(await reader.listSessions(200, 200, 1)).toMatchObject({ ok: false })
    client.checkout.sessions.list.mockResolvedValueOnce({ data: [session("cs_2", 200)], has_more: false }).mockResolvedValueOnce({ data: [], has_more: true })
    expect(await reader.listSessions(100, 200, 1)).toMatchObject({ ok: false, reason: "invalid_response" })
    expect(await reader.listSessions(100, 200, 1)).toMatchObject({ ok: false, reason: "invalid_response" })
  })
  it("projects targeted intent and charge, and reports errors without exposing Stripe errors", async () => {
    const { client, reader } = setup()
    client.paymentIntents.retrieve.mockResolvedValue({ id: "pi_1", livemode: false, status: "succeeded", amount: 1200, amount_received: 1200, currency: "EUR", latest_charge: "ch_1", metadata: {} })
    client.charges.retrieve.mockResolvedValue({ id: "ch_1", livemode: false, status: "succeeded", paid: true, captured: true, amount: 1200, amount_captured: 1200, amount_refunded: 0, refunded: false, currency: "EUR", payment_intent: "pi_1" })
    expect(await reader.intent("pi_1")).toMatchObject({ ok: true, value: { charge_id: "ch_1", currency: "eur" } })
    expect(await reader.charge("ch_1")).toMatchObject({ ok: true, value: { payment_intent_id: "pi_1", amount_refunded: 0 } })
    client.checkout.sessions.retrieve.mockRejectedValue(new Error("sensitive error"))
    client.paymentIntents.retrieve.mockRejectedValue(new Error("transient"))
    client.charges.retrieve.mockRejectedValue(new Error("transient"))
    expect(await reader.session("cs_1")).toEqual({ ok: false, reason: "unavailable" })
    expect(await reader.intent("pi_1")).toEqual({ ok: false, reason: "unavailable" })
    expect(await reader.charge("ch_1")).toEqual({ ok: false, reason: "unavailable" })
    client.accounts.retrieve.mockRejectedValue(new Error("transient"))
    expect(await reader.account()).toEqual({ ok: false, reason: "unavailable" })
  })
})
