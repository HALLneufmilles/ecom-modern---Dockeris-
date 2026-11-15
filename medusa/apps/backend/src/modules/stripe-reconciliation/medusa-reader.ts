import type { QueryGraphFunction } from "@medusajs/framework/types"
import type { References } from "./stripe-reader"

export type Scope = { entity: string; filters: Record<string, string>; with_deleted: true }
// Complete means all pages of this exact scope, including soft-deleted records.
// It is an observation, not a transactional snapshot or a global Order absence.
export type Reading<T> = { scope: Scope; rows: T[]; pages: number } & (
  | { state: "complete"; count: number }
  | { state: "incomplete"; reason: "unavailable" | "invalid_response" | "pagination_limit" }
)
export type Money = { amount: string; currency: string }
export type PaymentSession = Money & { id: string; collection_id: string; provider_id: string; stripe_session_id: string | null; stripe_intent_id: string | null; data_cart_id: string | null; data_collection_id: string | null; data_session_id: string | null; references: References }
export type Collection = Money & { id: string; references: References }
export type Cart = { id: string; currency: string; completed: boolean; references: References }
export type CartCollection = { id: string; cart_id: string; collection_id: string }
export type OrderLink = { id: string; order_id: string; cart_id?: string; collection_id?: string }
export type Order = { id: string; currency: string }
type Row = Record<string, unknown>
const object = (v: unknown): Row => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("Invalid object")
  return v as Row
}
const technical = (v: unknown): string => {
  if (typeof v !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(v)) throw new Error("Invalid reference")
  return v
}
const optional = (v: unknown): string | null => v == null ? null : technical(v)
const currency = (v: unknown): string => {
  if (typeof v !== "string" || !/^[a-zA-Z]{3}$/.test(v)) throw new Error("Invalid currency")
  return v.toLowerCase()
}
const money = (r: Row): Money => {
  const amount = String(r.amount)
  if (!/^(0|[1-9]\d*)(\.\d+)?$/.test(amount)) throw new Error("Invalid amount")
  return { amount, currency: currency(r.currency_code) }
}
const references = (v: unknown): References => {
  const m = v == null ? {} : object(v)
  return { project: optional(m.mvdw_project), environment: optional(m.mvdw_stripe_environment), cart: optional(m.medusa_cart_id), collection: optional(m.medusa_payment_collection_id), payment_session: optional(m.medusa_payment_session_id), expected_total: optional(m.medusa_expected_total) }
}
const paymentSession = (r: Row): PaymentSession => {
  const d = object(r.data)
  return { id: technical(r.id), ...money(r), provider_id: technical(r.provider_id), collection_id: technical(r.payment_collection_id), stripe_session_id: optional(d.id), stripe_intent_id: optional(d.payment_intent), data_cart_id: optional(d.cart_id), data_collection_id: optional(d.payment_collection_id), data_session_id: optional(d.session_id), references: references(r.metadata) }
}

// Inject query.graph.bind(query). No container, database, Stripe or mutation here.
// JSON data/metadata are indivisible through this API: only allowlisted technical
// values leave this boundary; never return/log raw rows (data can contain PII).
export class MedusaReader {
  constructor(private readonly graph: QueryGraphFunction, private readonly pageSize = 100, private readonly maxPages = 100) {}

  private async read<T extends { id: string }>(entity: string, filters: Record<string, string>, fields: string[], project: (r: Row) => T): Promise<Reading<T>> {
    const scope: Scope = { entity, filters: { ...filters }, with_deleted: true }
    const rows: T[] = []
    let pages = 0
    const fail = (reason: "unavailable" | "invalid_response" | "pagination_limit"): Reading<T> => ({ scope, rows, pages, state: "incomplete", reason })
    if (!Number.isSafeInteger(this.pageSize) || this.pageSize < 1 || this.pageSize > 1000 || !Number.isSafeInteger(this.maxPages) || this.maxPages < 1) return fail("invalid_response")
    try { Object.values(filters).forEach(technical) } catch { return fail("invalid_response") }
    let count: number | undefined
    const seen = new Set<string>()
    for (let page = 0; page < this.maxPages; page++) {
      let response: Awaited<ReturnType<QueryGraphFunction>>
      try {
        response = await this.graph({ entity, fields, filters, withDeleted: true, pagination: { skip: rows.length, take: this.pageSize, order: { id: "ASC" } } }, { cache: { enable: false } })
      } catch { return fail("unavailable") }
      pages++
      try {
        const m = response.metadata
        if (!Array.isArray(response.data) || !m || !Number.isSafeInteger(m.count) || m.count < 0 || m.skip !== rows.length || m.take !== this.pageSize || (count !== undefined && count !== m.count)) return fail("invalid_response")
        count = m.count
        if (response.data.length !== Math.min(this.pageSize, count - rows.length)) return fail("invalid_response")
        const projected = response.data.map(r => project(object(r)))
        for (const r of projected) {
          if (seen.has(r.id)) return fail("invalid_response")
          seen.add(r.id)
        }
        rows.push(...projected)
        if (rows.length === count) return { scope, rows, pages, state: "complete", count }
      } catch { return fail("invalid_response") }
    }
    return fail("pagination_limit")
  }

  // {} inventories ALL providers, including sessions unlinked to a Cart.
  // A provider/collection/id filter narrows the stated exhaustive scope only.
  paymentSessions(filters: { id?: string; payment_collection_id?: string; provider_id?: string } = {}): Promise<Reading<PaymentSession>> {
    return this.read("payment_session", filters as Record<string, string>, ["id", "amount", "currency_code", "provider_id", "payment_collection_id", "data", "metadata"], paymentSession)
  }
  collections(id: string): Promise<Reading<Collection>> {
    return this.read("payment_collection", { id }, ["id", "amount", "currency_code", "metadata"], r => ({ id: technical(r.id), ...money(r), references: references(r.metadata) }))
  }
  carts(id: string): Promise<Reading<Cart>> {
    return this.read("cart", { id }, ["id", "currency_code", "completed_at", "metadata"], r => {
      if (!("completed_at" in r) || (r.completed_at !== null && !(r.completed_at instanceof Date) && (typeof r.completed_at !== "string" || !Number.isFinite(Date.parse(r.completed_at))))) throw new Error("Invalid completion")
      return { id: technical(r.id), currency: currency(r.currency_code), completed: r.completed_at !== null, references: references(r.metadata) }
    })
  }
  cartCollections(collectionId: string): Promise<Reading<CartCollection>> {
    return this.read("cart_payment_collection", { payment_collection_id: collectionId }, ["id", "cart_id", "payment_collection_id"], r => ({ id: technical(r.id), cart_id: technical(r.cart_id), collection_id: technical(r.payment_collection_id) }))
  }
  cartOrders(cartId: string): Promise<Reading<OrderLink>> {
    return this.read("order_cart", { cart_id: cartId }, ["id", "cart_id", "order_id"], r => ({ id: technical(r.id), cart_id: technical(r.cart_id), order_id: technical(r.order_id) }))
  }
  collectionOrders(collectionId: string): Promise<Reading<OrderLink>> {
    return this.read("order_payment_collection", { payment_collection_id: collectionId }, ["id", "payment_collection_id", "order_id"], r => ({ id: technical(r.id), collection_id: technical(r.payment_collection_id), order_id: technical(r.order_id) }))
  }
  orders(id: string): Promise<Reading<Order>> {
    return this.read("order", { id }, ["id", "currency_code"], r => ({ id: technical(r.id), currency: currency(r.currency_code) }))
  }
}
