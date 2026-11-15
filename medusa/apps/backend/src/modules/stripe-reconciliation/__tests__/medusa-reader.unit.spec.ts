import type { QueryGraphFunction } from "@medusajs/framework/types"
import { MedusaReader } from "../medusa-reader"

const raw = (id: string) => ({ id, amount: 12, currency_code: "EUR", provider_id: "pp_stripe-checkout_stripe-checkout", payment_collection_id: "paycol_1", metadata: { medusa_cart_id: "cart_1", private_note: "discard" }, data: { id: "cs_1", session_id: id, cart_id: "cart_1", payment_collection_id: "paycol_1", customer_email: "fiction@example.invalid", checkout_url: "https://example.invalid" } })
const page = (data: unknown[], count = data.length, skip = 0, take = 2) => ({ data, metadata: { count, skip, take } })
const setup = (maxPages = 10) => {
  const graph = jest.fn()
  return { graph, reader: new MedusaReader(graph as QueryGraphFunction, 2, maxPages) }
}

describe("Medusa read-only projections and explicit exhaustive scopes", () => {
  it("inventories all payment sessions over counted ordered pages, not just one collection/provider", async () => {
    const { graph, reader } = setup()
    graph.mockResolvedValueOnce(page([raw("ps_1"), raw("ps_2")], 3)).mockResolvedValueOnce(page([raw("ps_3")], 3, 2))
    const r = await reader.paymentSessions()
    expect(r).toMatchObject({ state: "complete", count: 3, pages: 2, scope: { entity: "payment_session", filters: {}, with_deleted: true } })
    expect(graph.mock.calls.map(c => c[0].pagination)).toEqual([{ skip: 0, take: 2, order: { id: "ASC" } }, { skip: 2, take: 2, order: { id: "ASC" } }])
    expect(graph.mock.calls.every(c => c[0].withDeleted && Object.keys(c[0].filters).length === 0)).toBe(true)
    expect(graph.mock.calls.every(c => c[1].cache.enable === false)).toBe(true)
    expect(r.rows[0]).toMatchObject({ stripe_session_id: "cs_1", amount: "12", currency: "eur", references: { cart: "cart_1" } })
    expect(JSON.stringify(r)).not.toMatch(/fiction|customer_email|checkout_url|private_note|discard/)
  })
  it("keeps the scope of an empty successful filtered inventory", async () => {
    const { graph, reader } = setup()
    graph.mockResolvedValue(page([]))
    expect(await reader.paymentSessions({ provider_id: "pp_other" })).toMatchObject({ state: "complete", rows: [], count: 0, scope: { filters: { provider_id: "pp_other" } } })
  })
  it.each([
    ["missing count", { data: [] }],
    ["short partial page", page([raw("ps_1")], 3)],
    ["wrong offset", page([], 0, 1)],
    ["wrong limit", page([], 0, 0, 1)],
    ["negative count", page([], -1)],
    ["malformed row", page([{ ...raw("ps_1"), data: null }])],
    ["invalid amount", page([{ ...raw("ps_1"), amount: null }])],
    ["duplicate IDs", page([raw("ps_1"), raw("ps_1")])],
  ])("rejects %s as incomplete, never as absence", async (_label, response) => {
    const { graph, reader } = setup()
    graph.mockResolvedValue(response)
    expect(await reader.paymentSessions()).toMatchObject({ state: "incomplete", reason: "invalid_response" })
  })
  it("retains partial observations after a read error and does not retry", async () => {
    const { graph, reader } = setup()
    graph.mockResolvedValueOnce(page([raw("ps_1"), raw("ps_2")], 3)).mockRejectedValueOnce(new Error("private error details"))
    const r = await reader.paymentSessions()
    expect(r).toMatchObject({ state: "incomplete", reason: "unavailable", pages: 1 })
    expect(r.rows).toHaveLength(2)
    expect(graph).toHaveBeenCalledTimes(2)
    expect(JSON.stringify(r)).not.toContain("private error")
  })
  it("rejects changing counts or repeated pages and reports a bounded pagination limit", async () => {
    for (const second of [page([raw("ps_3")], 4, 2), page([raw("ps_1")], 3, 2)]) {
      const { graph, reader } = setup()
      graph.mockResolvedValueOnce(page([raw("ps_1"), raw("ps_2")], 3)).mockResolvedValueOnce(second)
      expect(await reader.paymentSessions()).toMatchObject({ state: "incomplete", reason: "invalid_response" })
    }
    const { graph, reader } = setup(1)
    graph.mockResolvedValue(page([raw("ps_1"), raw("ps_2")], 3))
    expect(await reader.paymentSessions()).toMatchObject({ state: "incomplete", reason: "pagination_limit" })
  })
  it("reads minimal Cart, Collection, Order and actual links including soft-deleted rows", async () => {
    const { graph, reader } = setup()
    graph.mockResolvedValueOnce(page([{ id: "cart_1", currency_code: "eur", completed_at: null, metadata: null }]))
      .mockResolvedValueOnce(page([{ id: "paycol_1", amount: "12.00", currency_code: "eur", metadata: null }]))
      .mockResolvedValueOnce(page([{ id: "link_1", cart_id: "cart_1", payment_collection_id: "paycol_1" }]))
      .mockResolvedValueOnce(page([{ id: "link_2", cart_id: "cart_1", order_id: "order_1" }]))
      .mockResolvedValueOnce(page([{ id: "link_3", payment_collection_id: "paycol_1", order_id: "order_1" }]))
      .mockResolvedValueOnce(page([{ id: "order_1", currency_code: "eur" }]))
    expect(await reader.carts("cart_1")).toMatchObject({ state: "complete", rows: [{ completed: false }] })
    expect(await reader.collections("paycol_1")).toMatchObject({ state: "complete", rows: [{ amount: "12.00" }] })
    expect(await reader.cartCollections("paycol_1")).toMatchObject({ rows: [{ cart_id: "cart_1", collection_id: "paycol_1" }] })
    expect(await reader.cartOrders("cart_1")).toMatchObject({ rows: [{ order_id: "order_1", cart_id: "cart_1" }] })
    expect(await reader.collectionOrders("paycol_1")).toMatchObject({ rows: [{ order_id: "order_1", collection_id: "paycol_1" }] })
    expect(await reader.orders("order_1")).toMatchObject({ rows: [{ id: "order_1", currency: "eur" }] })
    expect(graph.mock.calls.every(c => c[0].withDeleted)).toBe(true)
    expect(graph.mock.calls.flatMap(c => c[0].fields).some(f => ["*", "email", "customer_id", "shipping_address"].includes(f))).toBe(false)
  })
  it("does not confuse an inaccessible cart with an absent cart, or missing completion data with an unfinished cart", async () => {
    const { graph, reader } = setup()
    graph.mockRejectedValueOnce(new Error("not accessible"))
      .mockResolvedValueOnce(page([]))
      .mockResolvedValueOnce(page([{ id: "cart_1", currency_code: "eur" }]))
    expect(await reader.carts("cart_1")).toMatchObject({ state: "incomplete", reason: "unavailable" })
    expect(await reader.carts("cart_1")).toMatchObject({ state: "complete", rows: [] })
    expect(await reader.carts("cart_1")).toMatchObject({ state: "incomplete", reason: "invalid_response" })
  })
})
