import type { StripeScope } from "../payment-tracking/schema"
import { classifySession } from "./classify-session"
import { correlateSession, type Correlation, type MedusaEvidence } from "./correlate-session"
import type { MedusaReader } from "./medusa-reader"
import type { ReconciliationPersistence } from "./persistence"
import {
  assertDate, fail, fingerprint, normalizeIntent, normalizePage, sameAccount,
  validateScanScope, validateSessionScope, validateWindow,
  type Intent, type Recheck, type ScanScope, type Window,
} from "./persistence-contract"
import type { StripeReader, Read, Session } from "./stripe-reader"

type AccountScope = Omit<StripeScope, "stripe_checkout_session_id">
export type StoredRecheck = Omit<Recheck, "scope" | "expectedRevision"> & StripeScope & { revision: number }
export type Dependencies = {
  stripe: Pick<StripeReader, "account" | "listSessions" | "session" | "intent" | "charge">
  medusa: Pick<MedusaReader, "paymentSessions" | "collections" | "carts" | "cartCollections" | "cartOrders" | "collectionOrders" | "orders">
  persistence: Pick<ReconciliationPersistence, "checkpoint" | "openWindow" | "recheck" | "commitPage" | "dueRechecks" | "commitRecheck">
  // Read-only binding to an existing or explicitly reserved ID. R5 never
  // generates/reserves a dossier. The binding must remain stable across retries.
  caseId: (scope: StripeScope) => Promise<string | null>
}
export type Observation = { scope: StripeScope; correlation: Correlation }
export type ScanRequest = Window & {
  scope: ScanScope
  observedAt: Date
  // Explicit scheduling supplied by the trusted caller, never a hidden policy.
  retryAt: Date
  maxPages: number
  pageSize: number
  // null opens the first explicit window; a number opens a contiguous next one.
  // undefined only resumes an already-opened window.
  openRevision?: number | null
}

const receipt = (c: Correlation) => c.financial.evidence === "consistent"
  && ["succeeded", "partially_refunded", "refunded"].includes(c.financial.financial_status)
const date = (v: Date | null): Date | null => v === null ? null : new Date(v)
const sessionScope = (a: AccountScope, id: string): StripeScope => ({ stripe_account_id: a.stripe_account_id, stripe_environment: a.stripe_environment, stripe_checkout_session_id: id })
const accountScope = (a: AccountScope): AccountScope => ({ stripe_account_id: a.stripe_account_id, stripe_environment: a.stripe_environment })
function timing(observedAt: Date, retryAt: Date) {
  assertDate(observedAt); assertDate(retryAt)
  if (retryAt <= observedAt) fail("INVALID_INPUT", "An explicit future retry date is required.")
}
function bound(n: number, max: number) {
  if (!Number.isSafeInteger(n) || n < 1 || n > max) fail("INVALID_INPUT", "Explicit bounded batch size required.")
}

// No module registration, runtime clients, clock, jobs or payment mutations.
export class ReconciliationOrchestrator {
  constructor(private readonly deps: Dependencies) {}

  private async account(scope: AccountScope) {
    const result = await this.deps.stripe.account()
    if (!result.ok || result.value !== scope.stripe_account_id) fail("SCOPE_CONFLICT", "Stripe account could not be verified.")
    return result
  }

  private async correlate(scope: StripeScope, account: Read<string>, session: Read<Session>): Promise<Correlation> {
    const stripe: Parameters<typeof classifySession>[0] = {
      account, expected_account: scope.stripe_account_id,
      expected_livemode: scope.stripe_environment === "production", session,
    }
    if (session.ok && session.value.payment_intent_id) {
      stripe.intent = await this.deps.stripe.intent(session.value.payment_intent_id)
      if (stripe.intent.ok && stripe.intent.value.charge_id) stripe.charge = await this.deps.stripe.charge(stripe.intent.value.charge_id)
    }
    const financial = classifySession(stripe)
    if (!session.ok || financial.evidence !== "consistent" || financial.attribution !== "candidate") return correlateSession(stripe)
    const r = session.value.references
    const m = this.deps.medusa
    const [sessions, collection, cart, cart_collections, cart_orders, collection_orders] = await Promise.all([
      m.paymentSessions({ id: r.payment_session! }), m.collections(r.collection!), m.carts(r.cart!),
      m.cartCollections(r.collection!), m.cartOrders(r.cart!), m.collectionOrders(r.collection!),
    ])
    const evidence: MedusaEvidence = { sessions, collection, cart, cart_collections, cart_orders, collection_orders }
    if (cart_orders.state === "complete" && cart_orders.rows.length === 1) evidence.order = await m.orders(cart_orders.rows[0].order_id)
    return correlateSession(stripe, evidence)
  }

  private async prepare(scope: StripeScope, account: Read<string>, session: Read<Session>, observedAt: Date, retryAt: Date, previous: StoredRecheck | null) {
    if (previous && (!sameAccount(scope, previous) || previous.stripe_checkout_session_id !== scope.stripe_checkout_session_id)) fail("SCOPE_CONFLICT", "Stored recheck scope mismatch.")
    if (session.ok && session.value.id !== scope.stripe_checkout_session_id) fail("SCOPE_CONFLICT", "Retrieved Session identity mismatch.")
    const correlation = await this.correlate(scope, account, session)
    const verified = receipt(correlation)
    const first = previous?.first_verified_observed_at ? new Date(previous.first_verified_observed_at) : verified ? new Date(observedAt) : null
    // No grace decision here. Never substitute Session.created for success time.
    const recheck: Recheck = {
      scope, expectedRevision: previous?.revision ?? 0, attempts: previous ? previous.attempts + 1 : 0,
      observed_at: new Date(observedAt), state: "verification_required", next_check_at: new Date(retryAt),
      reason: correlation.status === "incomplete" ? "correlation_incomplete" : "verification_required",
      first_verified_observed_at: first,
      first_verified_source: previous?.first_verified_source ?? (verified ? "stripe_api" : null),
      verified_success_at: date(previous?.verified_success_at ?? null), success_event_id: previous?.success_event_id ?? null,
    }
    if (correlation.financial.financial_status === "pending" && correlation.financial.evidence === "consistent") {
      recheck.state = "pending"; recheck.reason = "async_pending"
    }
    if (correlation.status === "known_order" && verified) {
      recheck.state = "terminal"; recheck.next_check_at = null; recheck.reason = "resolved"
    }
    const intents: Intent[] = []
    // Only the first verified, attributed succeeded observation is prepared in
    // R5. No incident, refund or Order transition. In particular, a later refund
    // is not assigned the first success observation's timestamp.
    // R4 does not retain the financial status of earlier observations. An
    // existing first receipt could have been a refund: never backdate a new
    // succeeded intent to it. Already stored intentions remain untouched.
    if (session.ok && !previous?.first_verified_observed_at && correlation.attribution === "proven" && correlation.financial.financial_status === "succeeded" && verified && first) {
      const paymentCaseId = await this.deps.caseId(scope)
      if (paymentCaseId) {
        const transition = {
          action: "observe_payment" as const, source: "stripe_api" as const, payment_status: "succeeded" as const,
          payment_case_id: paymentCaseId, observed_at: first,
          stripe_payment_intent_id: session.value.payment_intent_id!,
          // PI/Charge have been strictly cross-checked by R2; no event invented.
        }
        const key = `recon-r5:${fingerprint({ scope, action: "observe_payment", payment_status: "succeeded" })}`
        const normalized = normalizeIntent({ scope, transition: { ...transition, idempotency_key: key } })
        intents.push({ scope: normalized.scope, transition: normalized.transition })
      }
    }
    return { recheck, intents, observation: { scope, correlation } }
  }

  async scan(request: ScanRequest): Promise<{ state: "complete" | "incomplete"; reason: string; pages: number; observations: Observation[] }> {
    const { scope, observedAt, retryAt, maxPages, pageSize } = request
    validateScanScope(scope); validateWindow(request); timing(observedAt, retryAt); bound(maxPages, 1000); bound(pageSize, 100)
    // R3 cannot supply a resource-time inventory with a resumable cursor. Do
    // not reuse Stripe creation bounds for Medusa or complete its checkpoint.
    if (scope.direction === "medusa_to_stripe") return { state: "incomplete", reason: "medusa_inventory_not_supported", pages: 0, observations: [] }
    const account = await this.account(scope)
    let cp = request.openRevision !== undefined
      ? await this.deps.persistence.openWindow(scope, { createdGte: request.createdGte, createdLt: request.createdLt }, request.openRevision)
      : await this.deps.persistence.checkpoint(scope)
    if (!cp || new Date(cp.created_gte).getTime() !== request.createdGte.getTime() || new Date(cp.created_lt).getTime() !== request.createdLt.getTime()) fail("WINDOW_CONFLICT", "Resume requires the exact explicit checkpoint window.")
    const observations: Observation[] = []
    const seen = new Set<string>()
    let pages = 0
    while (cp.page_status !== "complete" && pages < maxPages) {
      const read = await this.deps.stripe.listSessions(request.createdGte.getTime() / 1000, request.createdLt.getTime() / 1000, pageSize, cp.cursor ?? undefined)
      if (!read.ok) return { state: "incomplete", reason: "stripe_page_unavailable", pages, observations }
      const p = read.value
      if (typeof p.has_more !== "boolean" || p.sessions.length > pageSize || (p.has_more ? !p.sessions.length || p.next !== p.sessions[p.sessions.length - 1].id : p.next !== null)
        || p.sessions.some(s => !Number.isSafeInteger(s.created) || seen.has(s.id) || s.id === cp.cursor || s.created * 1000 < request.createdGte.getTime() || s.created * 1000 >= request.createdLt.getTime())) fail("PROGRESS_CONFLICT", "Invalid Stripe pagination evidence.")
      const results: Awaited<ReturnType<ReconciliationOrchestrator["prepare"]>>[] = []
      for (const s of p.sessions) {
        const session = sessionScope(scope, s.id)
        validateSessionScope(session)
        if (seen.has(s.id)) fail("CONTENT_CONFLICT", "Duplicate Session in scan.")
        seen.add(s.id)
        results.push(await this.prepare(session, account, { ok: true, value: s }, observedAt, retryAt, await this.deps.persistence.recheck(session)))
      }
      const page = normalizePage({ scope, createdGte: request.createdGte, createdLt: request.createdLt,
        pageKey: `r5:${fingerprint({ window: [request.createdGte, request.createdLt], revision: cp.revision, cursor: cp.cursor })}`,
        expectedRevision: cp.revision, expectedCursor: cp.cursor, nextCursor: p.next, complete: !p.has_more,
        rechecks: results.map(r => r.recheck), intents: results.flatMap(r => r.intents),
      })
      // R4 commits results, receipt and checkpoint atomically. Any conflict or
      // lost acknowledgement escapes; the next invocation reloads durable state.
      await this.deps.persistence.commitPage(page)
      pages++
      observations.push(...results.map(r => r.observation))
      cp = { ...cp, revision: cp.revision + 1, cursor: p.next, page_status: p.has_more ? "ready" : "complete" }
    }
    return { state: cp.page_status === "complete" ? "complete" : "incomplete", reason: cp.page_status === "complete" ? "window_pages_committed" : "page_budget", pages, observations }
  }

  async recheckDue(scope: AccountScope, observedAt: Date, retryAt: Date, limit: number): Promise<Observation[]> {
    validateSessionScope(sessionScope(scope, "cs_validation")); timing(observedAt, retryAt); bound(limit, 1000)
    const account = await this.account(scope)
    const rows: StoredRecheck[] = await this.deps.persistence.dueRechecks(accountScope(scope), observedAt, limit)
    if (rows.length > limit) fail("INVALID_INPUT", "Unbounded due batch.")
    const observations: Observation[] = []
    const seen = new Set<string>()
    for (const row of rows) {
      const target = sessionScope(scope, row.stripe_checkout_session_id)
      if (!sameAccount(scope, row) || row.state === "terminal" || !row.next_check_at || new Date(row.next_check_at) > observedAt || seen.has(target.stripe_checkout_session_id)) fail("SCOPE_CONFLICT", "Invalid due batch scope/state.")
      seen.add(target.stripe_checkout_session_id)
      // Intentionally no window/creation filter: asynchronous old sessions survive.
      const result = await this.prepare(target, account, await this.deps.stripe.session(target.stripe_checkout_session_id), observedAt, retryAt, row)
      await this.deps.persistence.commitRecheck(result.recheck, result.intents)
      observations.push(result.observation)
    }
    return observations
  }

  // Bounded positive lookup only, explicitly NOT an exhaustive reverse scan.
  // Sessions without usable verified reverse identifiers remain incomplete.
  async inspectMedusa(scope: AccountScope, paymentSessionIds: string[], observedAt: Date, retryAt: Date): Promise<{ state: "incomplete"; observations: Observation[]; unresolved: number }> {
    validateSessionScope(sessionScope(scope, "cs_validation")); timing(observedAt, retryAt); bound(paymentSessionIds.length, 100)
    if (new Set(paymentSessionIds).size !== paymentSessionIds.length || paymentSessionIds.some(id => !/^[A-Za-z0-9_-]{1,200}$/.test(id))) fail("INVALID_INPUT", "Distinct technical Payment Session IDs required.")
    const account = await this.account(scope)
    const observations: Observation[] = []
    const seen = new Set<string>()
    let unresolved = 0
    for (const id of paymentSessionIds) {
      const reading = await this.deps.medusa.paymentSessions({ id })
      const p = reading.rows[0]
      if (reading.state !== "complete" || reading.count !== 1 || reading.rows.length !== 1 || p.id !== id
        || reading.scope.entity !== "payment_session" || !reading.scope.with_deleted || Object.keys(reading.scope.filters).length !== 1 || reading.scope.filters.id !== id
        || p.provider_id !== "pp_stripe-checkout_stripe-checkout" || !p.stripe_session_id) { unresolved++; continue }
      const target = sessionScope(scope, p.stripe_session_id)
      validateSessionScope(target)
      if (seen.has(target.stripe_checkout_session_id)) { unresolved++; continue }
      seen.add(target.stripe_checkout_session_id)
      const s = await this.deps.stripe.session(target.stripe_checkout_session_id)
      // A reverse identifier must agree with Stripe's own forward reference.
      if (s.ok && s.value.references.payment_session !== id) { unresolved++; continue }
      const result = await this.prepare(target, account, s, observedAt, retryAt, await this.deps.persistence.recheck(target))
      await this.deps.persistence.commitRecheck(result.recheck, result.intents)
      observations.push(result.observation)
    }
    return { state: "incomplete", observations, unresolved }
  }
}
