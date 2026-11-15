import { ReconciliationOrchestrator, type Dependencies, type StoredRecheck } from "../orchestrate"
import { ReconciliationPersistence } from "../persistence"
import { fingerprint, normalizePage, scopeKey, type Page, type Recheck } from "../persistence-contract"
import type { Reading } from "../medusa-reader"
import type { Session } from "../stripe-reader"

const scope = { stripe_account_id: "acct_fixture", stripe_environment: "test" as const, direction: "stripe_to_medusa" as const }
const target = { stripe_account_id: scope.stripe_account_id, stripe_environment: scope.stripe_environment, stripe_checkout_session_id: "cs_1" }
const observedAt = new Date("2026-11-04T12:00:00Z")
const retryAt = new Date("2026-11-04T13:00:00Z")
const request = () => ({ scope, createdGte: new Date(0), createdLt: new Date(100000), observedAt, retryAt, maxPages: 2, pageSize: 10 })
const refs = { project: "MVDW", environment: "test", cart: "cart_1", collection: "paycol_1", payment_session: "ps_1", expected_total: "1200" }
const session = (id = "cs_1"): Session => ({ id, created: 1, livemode: false, status: "complete", payment_status: "paid", mode: "payment", amount: 1200, currency: "eur", payment_intent_id: "pi_1", client_reference_id: "cart_1", references: refs })
const ok = <T>(value: T) => ({ ok: true as const, value })
const read = <T>(entity: string, filters: Record<string, string>, rows: T[]): Reading<T> => ({ scope: { entity, filters, with_deleted: true }, rows, pages: 1, state: "complete", count: rows.length })

function fixture() {
  const states = new Map<string, StoredRecheck>()
  const intents = new Map<string, unknown>()
  let cp: any = { ...scope, created_gte: new Date(0), created_lt: new Date(100000), cursor: null, revision: 0, page_status: "ready" }
  const save = (r: Recheck) => {
    const { scope: s, expectedRevision, ...rest } = r
    states.set(scopeKey(s), { ...s, ...rest, revision: expectedRevision + 1 })
  }
  const persistence = {
    checkpoint: jest.fn(async () => cp && { ...cp }),
    openWindow: jest.fn(async () => ({ ...cp })),
    recheck: jest.fn(async s => states.get(scopeKey(s)) ?? null),
    commitPage: jest.fn(async (raw: Page) => {
      const p = normalizePage(raw)
      if (cp.revision !== p.expectedRevision) throw new Error("revision_collision")
      for (const i of p.intents) {
        const old = intents.get(i.transition.idempotency_key)
        if (old && fingerprint(old) !== fingerprint(i)) throw new Error("intent_conflict")
      }
      p.rechecks.forEach(save)
      p.intents.forEach(i => intents.set(i.transition.idempotency_key, i))
      cp = { ...cp, revision: cp.revision + 1, cursor: p.nextCursor, page_status: p.complete ? "complete" : "ready" }
      return { replayed: false, receipt: {} }
    }),
    dueRechecks: jest.fn(async () => [...states.values()].filter(r => r.state !== "terminal" && r.next_check_at! <= observedAt)),
    commitRecheck: jest.fn(async (r: Recheck, proposed: any[] = []) => {
      save(r)
      proposed.forEach(i => intents.set(i.transition.idempotency_key, i))
      return {}
    }),
  }
  const stripe = {
    account: jest.fn(async () => ok(scope.stripe_account_id)),
    listSessions: jest.fn(async () => ok({ sessions: [session()], has_more: false, next: null as string | null })),
    session: jest.fn(async (id: string) => ok(session(id))),
    intent: jest.fn(async () => ok({ id: "pi_1", livemode: false, status: "succeeded", amount: 1200, amount_received: 1200, currency: "eur", charge_id: "ch_1", references: refs })),
    charge: jest.fn(async () => ok({ id: "ch_1", livemode: false, status: "succeeded", paid: true, captured: true, amount: 1200, amount_captured: 1200, amount_refunded: 0, refunded: false, currency: "eur", payment_intent_id: "pi_1" })),
  }
  const medusa = {
    paymentSessions: jest.fn(async () => read("payment_session", { id: "ps_1" }, [{ id: "ps_1", amount: "12", currency: "eur", collection_id: "paycol_1", provider_id: "pp_stripe-checkout_stripe-checkout", stripe_session_id: "cs_1", stripe_intent_id: "pi_1", data_cart_id: "cart_1", data_collection_id: "paycol_1", data_session_id: "ps_1", references: refs }])),
    collections: jest.fn(async () => read("payment_collection", { id: "paycol_1" }, [{ id: "paycol_1", amount: "12", currency: "eur", references: refs }])),
    carts: jest.fn(async () => read("cart", { id: "cart_1" }, [{ id: "cart_1", currency: "eur", completed: false, references: refs }])),
    cartCollections: jest.fn(async () => read("cart_payment_collection", { payment_collection_id: "paycol_1" }, [{ id: "cc_1", cart_id: "cart_1", collection_id: "paycol_1" }])),
    cartOrders: jest.fn(async () => read("order_cart", { cart_id: "cart_1" }, [] as any[])),
    collectionOrders: jest.fn(async () => read("order_payment_collection", { payment_collection_id: "paycol_1" }, [] as any[])),
    orders: jest.fn(async () => read("order", { id: "order_1" }, [{ id: "order_1", currency: "eur" }])),
  }
  const caseId = jest.fn(async () => "paycase_existing" as string | null)
  const deps = { stripe, medusa, persistence, caseId } as unknown as Dependencies
  return { run: new ReconciliationOrchestrator(deps), stripe, medusa, persistence, caseId, states, intents, cp: () => cp, setCp: (v: any) => { cp = v } }
}

describe("R5 explicit orchestration with injected readers and storage", () => {
  it("commits successive pages with results before continuing the durable cursor/revision", async () => {
    const f = fixture()
    f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [session()], has_more: true, next: "cs_1" }))
      .mockResolvedValueOnce(ok({ sessions: [], has_more: false, next: null }))
    const result = await f.run.scan(request())
    expect(result).toMatchObject({ state: "complete", pages: 2 })
    expect(f.stripe.listSessions.mock.calls[1]).toEqual([0, 100, 10, "cs_1"])
    expect(f.persistence.commitPage.mock.calls.map(([p]) => [p.expectedRevision, p.expectedCursor])).toEqual([[0, null], [1, "cs_1"]])
    expect(f.states.size).toBe(1)
    expect(f.intents.size).toBe(1)
    expect(f.cp()).toMatchObject({ revision: 2, page_status: "complete" })
  })

  it("stops at its budget and resumes from the persisted cursor without rediscovering old sessions", async () => {
    const f = fixture()
    f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [session()], has_more: true, next: "cs_1" }))
    expect(await f.run.scan({ ...request(), maxPages: 1 })).toMatchObject({ state: "incomplete", reason: "page_budget" })
    f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [], has_more: false, next: null }))
    await f.run.scan(request())
    expect(f.stripe.listSessions.mock.calls[1]).toEqual([0, 100, 10, "cs_1"])
    expect(f.intents.size).toBe(1)
    expect((await f.run.scan(request())).pages).toBe(0)
    expect(f.stripe.listSessions).toHaveBeenCalledTimes(2)
  })

  it("does not commit or advance on a reader failure before commit", async () => {
    const f = fixture()
    f.medusa.collections.mockRejectedValueOnce(new Error("transient"))
    await expect(f.run.scan(request())).rejects.toThrow("transient")
    expect(f.persistence.commitPage).not.toHaveBeenCalled()
    expect(f.cp().revision).toBe(0)
  })

  it("does not continue after commit failure or revision collision", async () => {
    for (const message of ["transaction_rollback", "revision_collision"]) {
      const f = fixture()
      f.persistence.commitPage.mockRejectedValueOnce(new Error(message))
      await expect(f.run.scan(request())).rejects.toThrow(message)
      expect(f.stripe.listSessions).toHaveBeenCalledTimes(1)
      expect(f.cp().revision).toBe(0)
      expect(f.states.size).toBe(0)
    }
  })

  it("reloads the durable checkpoint after a lost commit acknowledgement", async () => {
    const f = fixture()
    const commit = f.persistence.commitPage.getMockImplementation()!
    f.persistence.commitPage.mockImplementationOnce(async p => { await commit(p); throw new Error("ack_lost") })
    await expect(f.run.scan(request())).rejects.toThrow("ack_lost")
    expect(await f.run.scan(request())).toMatchObject({ state: "complete", pages: 0 })
    expect(f.intents.size).toBe(1)
  })

  it("rejects incomplete, duplicate or nonadvancing Stripe pagination without a commit", async () => {
    const pages = [
      { sessions: [], has_more: true, next: "cs_1" },
      { sessions: [session()], has_more: true, next: null },
      { sessions: [session(), session()], has_more: false, next: null },
      { sessions: [{ ...session(), created: 100 }], has_more: false, next: null },
      { sessions: [{ ...session(), created: NaN }], has_more: false, next: null },
    ]
    for (const page of pages) {
      const f = fixture()
      f.stripe.listSessions.mockResolvedValueOnce(ok(page))
      await expect(f.run.scan(request())).rejects.toThrow()
      expect(f.persistence.commitPage).not.toHaveBeenCalled()
    }
  })

  it("leaves a failed page read incomplete, without results or checkpoint progress", async () => {
    const f = fixture()
    f.stripe.listSessions.mockResolvedValueOnce({ ok: false, reason: "unavailable" } as any)
    expect(await f.run.scan(request())).toMatchObject({ state: "incomplete", pages: 0 })
    expect(f.persistence.commitPage).not.toHaveBeenCalled()
  })

  it("preserves incomplete Medusa pagination as recheckable without an intention", async () => {
    const f = fixture()
    const m = await f.medusa.cartOrders()
    f.medusa.cartOrders.mockResolvedValue({ ...m, state: "incomplete", reason: "pagination_limit" } as any)
    const result = await f.run.scan(request())
    expect(result.observations[0].correlation.status).toBe("incomplete")
    expect(f.intents.size).toBe(0)
    expect([...f.states.values()][0]).toMatchObject({ state: "verification_required", reason: "correlation_incomplete", next_check_at: retryAt })
  })

  it("does not invent success proof from a paid Session without PI/Charge verification", async () => {
    const f = fixture()
    f.stripe.charge.mockResolvedValueOnce({ ok: false, reason: "unavailable" } as any)
    await f.run.scan(request())
    expect([...f.states.values()][0]).toMatchObject({ first_verified_observed_at: null, verified_success_at: null, success_event_id: null })
    expect(f.intents.size).toBe(0)
  })

  it("defers contradictions between Stripe and Medusa instead of qualifying an incident", async () => {
    const f = fixture()
    const m = await f.medusa.collections()
    m.rows[0].amount = "99"
    f.medusa.collections.mockResolvedValue(m)
    const result = await f.run.scan(request())
    expect(result.observations[0].correlation).toMatchObject({ status: "uncertain", reason: "amount_mismatch" })
    expect(f.intents.size).toBe(0)
  })

  it("requires a stable existing/reserved dossier ID before preparing an intention", async () => {
    const f = fixture()
    f.caseId.mockResolvedValue(null)
    await f.run.scan(request())
    expect(f.states.size).toBe(1)
    expect(f.intents.size).toBe(0)
  })

  it("does not overwrite a contradictory existing intention or advance its page", async () => {
    const f = fixture()
    const key = `recon-r5:${fingerprint({ scope: target, action: "observe_payment", payment_status: "succeeded" })}`
    const existing = { scope: target, transition: { payment_case_id: "paycase_other", observed_at: new Date(0) } }
    f.intents.set(key, existing)
    await expect(f.run.scan(request())).rejects.toThrow("intent_conflict")
    expect(f.intents.get(key)).toBe(existing)
    expect(f.cp().revision).toBe(0)
    expect(f.states.size).toBe(0)
  })

  it("keeps unpaid asynchronous Sessions pending without receipt or intention", async () => {
    const f = fixture()
    f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [{ ...session(), payment_status: "unpaid", payment_intent_id: null }], has_more: false, next: null }))
    await f.run.scan(request())
    expect([...f.states.values()][0]).toMatchObject({ state: "pending", reason: "async_pending", first_verified_observed_at: null, next_check_at: retryAt })
    expect(f.intents.size).toBe(0)
  })

  it("does not prepare an intention for uncertain MVDW provenance", async () => {
    const f = fixture()
    f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [{ ...session(), references: { ...refs, project: null } }], has_more: false, next: null }))
    expect((await f.run.scan(request())).observations[0].correlation.attribution).toBe("uncertain")
    expect(f.intents.size).toBe(0)
    expect([...f.states.values()][0].state).toBe("verification_required")
  })

  it("never backdates a new intention to an earlier receipt with unknown financial status", async () => {
    const f = fixture()
    f.caseId.mockResolvedValueOnce(null)
    await f.run.scan(request())
    const previous = [...f.states.values()][0]
    f.states.set(scopeKey(target), { ...previous, next_check_at: observedAt })
    await f.run.recheckDue(target, observedAt, retryAt, 10)
    expect(f.persistence.commitRecheck.mock.calls[0][1]).toEqual([])
    expect(f.intents.size).toBe(0)
  })

  it("only terminates a recheck when the attributed Order is actually read", async () => {
    const f = fixture()
    f.medusa.cartOrders.mockResolvedValue(read("order_cart", { cart_id: "cart_1" }, [{ id: "oc_1", cart_id: "cart_1", order_id: "order_1" }]))
    f.medusa.collectionOrders.mockResolvedValue(read("order_payment_collection", { payment_collection_id: "paycol_1" }, [{ id: "op_1", collection_id: "paycol_1", order_id: "order_1" }]))
    const result = await f.run.scan(request())
    expect(result.observations[0].correlation.status).toBe("known_order")
    expect([...f.states.values()][0]).toMatchObject({ state: "terminal", reason: "resolved", next_check_at: null })
    expect([...f.intents.values()].every((i: any) => i.transition.action === "observe_payment")).toBe(true)
  })

  it("rechecks old asynchronous sessions independently of scan windows and preserves immutable evidence", async () => {
    const f = fixture()
    await f.run.scan(request())
    const first = [...f.states.values()][0]
    const original = [...f.intents.values()][0]
    f.states.set(scopeKey(target), { ...first, state: "pending", next_check_at: observedAt, verified_success_at: new Date("2026-10-01T00:00:00Z"), success_event_id: "evt_original" })
    f.stripe.session.mockResolvedValueOnce(ok({ ...session(), created: 0 }))
    await f.run.recheckDue(target, new Date("2026-11-04T12:30:00Z"), retryAt, 10)
    const [r, proposed] = f.persistence.commitRecheck.mock.calls[0]
    expect(r).toMatchObject({ expectedRevision: 1, attempts: 1, first_verified_observed_at: observedAt, first_verified_source: "stripe_api", verified_success_at: new Date("2026-10-01T00:00:00Z"), success_event_id: "evt_original" })
    expect(proposed).toEqual([])
    expect([...f.intents.values()][0]).toEqual(original)
    expect(f.intents.size).toBe(1)
    expect(f.persistence.commitPage).toHaveBeenCalledTimes(1)
  })

  it("retains transient failed rechecks and their next explicit deadline", async () => {
    const f = fixture()
    await f.run.scan(request())
    const previous = [...f.states.values()][0]
    f.states.set(scopeKey(target), { ...previous, next_check_at: observedAt })
    f.stripe.session.mockResolvedValueOnce({ ok: false, reason: "unavailable" } as any)
    await f.run.recheckDue(target, observedAt, retryAt, 10)
    expect(f.persistence.commitRecheck.mock.calls[0][0]).toMatchObject({ state: "verification_required", next_check_at: retryAt, first_verified_observed_at: observedAt })
    expect(f.persistence.commitRecheck.mock.calls[0][1]).toEqual([])
  })

  it("does not conflate Session creation, first API observation and independently verified success event", async () => {
    const f = fixture()
    await f.run.scan(request())
    const r = [...f.states.values()][0]
    expect(r.first_verified_observed_at).toEqual(observedAt)
    expect(r.verified_success_at).toBeNull()
    expect([...f.intents.values()][0]).toMatchObject({ transition: { action: "observe_payment", source: "stripe_api", observed_at: observedAt } })
    expect([...f.intents.values()][0]).not.toHaveProperty("transition.verified_success_at")
  })

  it("rejects account mismatch before opening a window and isolates test/production proof", async () => {
    const f = fixture()
    f.stripe.account.mockResolvedValueOnce(ok("acct_other"))
    await expect(f.run.scan({ ...request(), openRevision: null })).rejects.toThrow()
    expect(f.persistence.openWindow).not.toHaveBeenCalled()
    const prod = { ...scope, stripe_environment: "production" as const }
    f.setCp({ ...f.cp(), ...prod })
    const result = await f.run.scan({ ...request(), scope: prod })
    expect(result.observations[0].correlation.status).toBe("uncertain")
    expect(f.persistence.commitPage.mock.calls[0][0].scope).toEqual(prod)
    expect(f.intents.size).toBe(0)
  })

  it("requires explicit initialization and exact resume bounds", async () => {
    const f = fixture()
    f.setCp(null)
    await expect(f.run.scan(request())).rejects.toThrow()
    expect(f.persistence.openWindow).not.toHaveBeenCalled()
    const g = fixture()
    await g.run.scan({ ...request(), openRevision: null })
    expect(g.persistence.openWindow).toHaveBeenCalledWith(scope, { createdGte: new Date(0), createdLt: new Date(100000) }, null)
    await expect(g.run.scan({ ...request(), createdLt: new Date(200000) })).rejects.toThrow()
  })

  it("never opens or advances the reverse checkpoint with Stripe creation bounds", async () => {
    const f = fixture()
    expect(await f.run.scan({ ...request(), scope: { ...scope, direction: "medusa_to_stripe" }, openRevision: null })).toMatchObject({ state: "incomplete", reason: "medusa_inventory_not_supported" })
    expect(f.persistence.openWindow).not.toHaveBeenCalled()
    expect(f.persistence.commitPage).not.toHaveBeenCalled()
    expect(f.stripe.listSessions).not.toHaveBeenCalled()
  })

  it("supports explicit reverse identifiers without claiming inventory completeness", async () => {
    const f = fixture()
    const result = await f.run.inspectMedusa(target, ["ps_1"], observedAt, retryAt)
    expect(result).toMatchObject({ state: "incomplete", unresolved: 0 })
    expect(result.observations[0].correlation.status).toBe("verified_absent_order")
    expect(f.persistence.commitRecheck).toHaveBeenCalledTimes(1)
    expect(f.persistence.commitPage).not.toHaveBeenCalled()
  })

  it("does not infer absent payment from partial or contradictory reverse lookup", async () => {
    const f = fixture()
    const m = await f.medusa.paymentSessions()
    f.medusa.paymentSessions.mockResolvedValueOnce({ ...m, state: "incomplete", reason: "pagination_limit" } as any)
    expect(await f.run.inspectMedusa(target, ["ps_1"], observedAt, retryAt)).toMatchObject({ state: "incomplete", unresolved: 1, observations: [] })
    f.stripe.session.mockResolvedValueOnce(ok({ ...session(), references: { ...refs, payment_session: "ps_other" } }))
    expect(await f.run.inspectMedusa(target, ["ps_1"], observedAt, retryAt)).toMatchObject({ unresolved: 1, observations: [] })
    expect(f.persistence.commitRecheck).not.toHaveBeenCalled()
  })

  it("refuses cross-account due rows before reading or writing their Session", async () => {
    const f = fixture()
    await f.run.scan(request())
    const row = [...f.states.values()][0]
    f.persistence.dueRechecks.mockResolvedValueOnce([{ ...row, stripe_account_id: "acct_other", next_check_at: observedAt }])
    await expect(f.run.recheckDue(target, observedAt, retryAt, 1)).rejects.toThrow()
    expect(f.stripe.session).not.toHaveBeenCalled()
    expect(f.persistence.commitRecheck).not.toHaveBeenCalled()
  })

  it("reads the exact current R4 recheck with bound scope, including non-due/terminal records", async () => {
    const raw = jest.fn(async () => ({ rows: [{ revision: 7, state: "terminal" }], rowCount: 1 }))
    const store = new ReconciliationPersistence({ raw, transaction: jest.fn() })
    expect(await store.recheck(target)).toEqual({ revision: 7, state: "terminal" })
    expect(raw).toHaveBeenCalledWith(expect.stringContaining("stripe_account_id = ? AND stripe_environment = ? AND stripe_checkout_session_id = ?"), ["acct_fixture", "test", "cs_1"])
    await expect(store.recheck({ ...target, stripe_account_id: "platform" })).rejects.toThrow()
    expect(raw).toHaveBeenCalledTimes(1)
  })
})
