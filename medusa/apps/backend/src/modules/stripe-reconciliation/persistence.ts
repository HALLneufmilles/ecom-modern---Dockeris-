import { generateEntityId } from "@medusajs/framework/utils"
import { type StripeScope } from "../payment-tracking/schema"
import { transitionFingerprint } from "../payment-tracking/transitions"
import {
  type Intent, type Page, type Recheck, type ScanScope, type Window, type Reason, REASONS,
  assertCounter, assertDate, decodeTransition, fail, fingerprint, normalizeIntent, normalizePage,
  sameSession, scopeKey, validateRecheck, validateScanScope, validateSessionScope, validateWindow,
} from "./persistence-contract"

// Same injected Knex/PG_CONNECTION transaction boundary as payment-tracking.
// SQL identifiers are fixed; only values are bound. No network, timer or worker.
export type Sql = { raw(sql: string, bindings?: unknown[]): Promise<{ rows: any[]; rowCount: number }> }
export type Connection = Sql & { transaction<T>(callback: (tx: Sql) => Promise<T>): Promise<T> }
const accountBindings = (scope: Omit<StripeScope, "stripe_checkout_session_id">) => [scope.stripe_account_id, scope.stripe_environment]
const scanBindings = (scope: ScanScope) => [...accountBindings(scope), scope.direction]
const sessionBindings = (scope: StripeScope) => [...accountBindings(scope), scope.stripe_checkout_session_id]
const accountWhere = "stripe_account_id = ? AND stripe_environment = ?"
const scanWhere = `${accountWhere} AND direction = ?`
const sessionWhere = `${accountWhere} AND stripe_checkout_session_id = ?`
const sameTime = (a: Date | string | null, b: Date | string | null) => a === null || b === null ? a === b : new Date(a).getTime() === new Date(b).getTime()
const lock = async (tx: Sql, key: string) => { await tx.raw("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [key]) }
const first = async (tx: Sql, sql: string, bindings: unknown[]) => (await tx.raw(sql, bindings)).rows[0]

export class ReconciliationPersistence {
  constructor(private readonly connection: Connection) {}

  async checkpoint(scope: ScanScope) {
    validateScanScope(scope)
    return await first(this.connection, `SELECT * FROM reconciliation_checkpoint WHERE ${scanWhere}`, scanBindings(scope)) ?? null
  }

  // Read the current revision/provenance, including terminal or not-yet-due
  // sessions. A due-only list cannot safely prepare a page rediscovery.
  async recheck(scope: StripeScope) {
    validateSessionScope(scope)
    return await first(this.connection, `SELECT * FROM reconciliation_recheck WHERE ${sessionWhere}`, sessionBindings(scope)) ?? null
  }

  // Explicit bounds only. null revision creates the first window; a numeric
  // revision opens the next contiguous window after a completed one. No default
  // date, automatic checkpoint creation, overlap, rewind or silent reset.
  async openWindow(scope: ScanScope, window: Window, expectedRevision: number | null) {
    validateScanScope(scope); validateWindow(window)
    if (expectedRevision !== null) assertCounter(expectedRevision)
    const captured = { ...window, createdGte: new Date(window.createdGte), createdLt: new Date(window.createdLt) }
    const capturedScope = { ...scope }
    return this.connection.transaction(async tx => {
      await lock(tx, `recon-checkpoint:${scopeKey(capturedScope)}`)
      const previous = await first(tx, `SELECT * FROM reconciliation_checkpoint WHERE ${scanWhere} FOR UPDATE`, scanBindings(capturedScope))
      if (previous) {
        const sameBounds = sameTime(previous.created_gte, captured.createdGte) && sameTime(previous.created_lt, captured.createdLt)
        if (expectedRevision === null && sameBounds) return previous // lost initial acknowledgement
        if (expectedRevision === null) fail("WINDOW_CONFLICT", "Scope already initialized with different window bounds.")
        // A retry of a window opening can follow already committed pages.
        if (expectedRevision !== null && sameBounds && previous.revision >= expectedRevision + 1) {
          const receipt = await first(tx, `SELECT * FROM reconciliation_page WHERE checkpoint_id = ? AND page_key = ?`, [previous.id, `window:${expectedRevision}`])
          if (receipt?.request_fingerprint === fingerprint(captured)) return previous
        }
        if (expectedRevision === null || previous.revision !== expectedRevision || previous.page_status !== "complete") fail("PROGRESS_CONFLICT", "Checkpoint ownership/revision or completion changed.")
        if (!sameTime(previous.created_lt, captured.createdGte)) fail("WINDOW_CONFLICT", "Next window must continue the completed bound exactly.")
        const row = await first(tx, `UPDATE reconciliation_checkpoint SET created_gte = ?, created_lt = ?, cursor = NULL, page_status = 'ready', revision = revision + 1, window_started_at = now(), completed_at = NULL, last_page_committed_at = NULL, updated_at = now() WHERE id = ? RETURNING *`, [captured.createdGte, captured.createdLt, previous.id])
        await tx.raw(`INSERT INTO reconciliation_page (id, checkpoint_id, page_key, request_fingerprint, committed_revision, committed_at) VALUES (?, ?, ?, ?, ?, now())`, [generateEntityId(undefined, "reconpage"), row.id, `window:${expectedRevision}`, fingerprint(captured), row.revision])
        return row
      }
      if (expectedRevision !== null) fail("PROGRESS_CONFLICT", "No checkpoint exists for the expected revision.")
      return first(tx, `INSERT INTO reconciliation_checkpoint (id, stripe_account_id, stripe_environment, direction, created_gte, created_lt, window_started_at) VALUES (?, ?, ?, ?, ?, ?, now()) RETURNING *`, [generateEntityId(undefined, "reconcp"), ...scanBindings(capturedScope), captured.createdGte, captured.createdLt])
    })
  }

  private async resultLocks(tx: Sql, rechecks: Recheck[], intents: Intent[]) {
    // Global ordering across pages/directions/rechecks prevents lock inversion.
    // Share the payment-tracking key/case locks when inspecting its journal.
    const keys = new Set<string>()
    for (const r of rechecks) keys.add(`recon-session:${scopeKey(r.scope)}`)
    for (const i of intents) {
      keys.add(`recon-session:${scopeKey(i.scope)}`)
      keys.add(`payment-tracking-key:${i.transition.idempotency_key}`)
      keys.add(`payment-tracking:${i.transition.payment_case_id}`)
    }
    for (const key of [...keys].sort()) await lock(tx, key)
  }

  private async putRecheck(tx: Sql, input: Recheck, hash = fingerprint(input)) {
    const previous = await first(tx, `SELECT * FROM reconciliation_recheck WHERE ${sessionWhere} FOR UPDATE`, sessionBindings(input.scope))
    if (previous?.content_fingerprint === hash) return previous // exact replay, including expectedRevision
    if ((previous?.revision ?? 0) !== input.expectedRevision) fail("PROGRESS_CONFLICT", "Session recheck revision changed.")
    if (input.attempts !== (previous ? previous.attempts + 1 : 0)) fail("PROGRESS_CONFLICT", "Recheck attempt count must advance exactly once.")
    if (previous) {
      if (input.observed_at < new Date(previous.observed_at)) fail("PROGRESS_CONFLICT", "Stale session observation.")
      for (const field of ["first_verified_observed_at", "verified_success_at"] as const) {
        if (previous[field] !== null && !sameTime(previous[field], input[field])) fail("CONTENT_CONFLICT", "Verified temporal evidence is immutable once stored.")
      }
      for (const field of ["first_verified_source", "success_event_id"] as const) {
        if (previous[field] !== null && previous[field] !== input[field]) fail("CONTENT_CONFLICT", "Verified temporal provenance cannot be replaced.")
      }
    }
    const values = [input.state, input.next_check_at, input.attempts, input.observed_at, input.reason, input.first_verified_observed_at, input.first_verified_source, input.verified_success_at, input.success_event_id, hash]
    if (previous) return first(tx, `UPDATE reconciliation_recheck SET state = ?, next_check_at = ?, attempts = ?, observed_at = ?, reason = ?, first_verified_observed_at = ?, first_verified_source = ?, verified_success_at = ?, success_event_id = ?, content_fingerprint = ?, revision = revision + 1, updated_at = now() WHERE id = ? RETURNING *`, [...values, previous.id])
    return first(tx, `INSERT INTO reconciliation_recheck (id, stripe_account_id, stripe_environment, stripe_checkout_session_id, revision, state, next_check_at, attempts, observed_at, reason, first_verified_observed_at, first_verified_source, verified_success_at, success_event_id, content_fingerprint) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`, [generateEntityId(undefined, "reconcheck"), ...sessionBindings(input.scope), ...values])
  }

  private async putIntent(tx: Sql, input: Intent) {
    const normalized = normalizeIntent(input)
    const hash = fingerprint({ scope: normalized.scope, transition: normalized.transition })
    const t = normalized.transition
    const previous = await first(tx, "SELECT * FROM reconciliation_intent WHERE idempotency_key = ? FOR UPDATE", [t.idempotency_key])
    if (previous) {
      if (previous.content_fingerprint !== hash || previous.request_fingerprint !== normalized.request_fingerprint) fail("CONTENT_CONFLICT", "Intent key is already associated with different immutable content.")
      return previous
    }
    // A stable reserved ID may precede the dossier. Never silently bind it to a
    // different existing dossier/session, nor rewrite the transition on retry.
    const targets = (await tx.raw(`SELECT id AS payment_case_id, stripe_account_id, stripe_environment, stripe_checkout_session_id FROM payment_case WHERE id = ? OR (${sessionWhere}) UNION ALL SELECT payment_case_id, stripe_account_id, stripe_environment, stripe_checkout_session_id FROM reconciliation_intent WHERE payment_case_id = ? OR (${sessionWhere})`, [t.payment_case_id, ...sessionBindings(input.scope), t.payment_case_id, ...sessionBindings(input.scope)])).rows
    if (targets.some(row => row.payment_case_id !== t.payment_case_id || !sameSession(row, input.scope))) fail("SCOPE_CONFLICT", "Stable dossier reservation conflicts with the Stripe scope.")
    const history = await first(tx, "SELECT request_fingerprint FROM payment_history_entry WHERE idempotency_key = ?", [t.idempotency_key])
    if (history && history.request_fingerprint !== normalized.request_fingerprint) fail("CONTENT_CONFLICT", "Key already applied with different payment-tracking content.")
    return first(tx, `INSERT INTO reconciliation_intent (id, stripe_account_id, stripe_environment, stripe_checkout_session_id, payment_case_id, idempotency_key, request_fingerprint, content_fingerprint, transition_payload, observed_at, next_attempt_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?, now()) RETURNING *`, [generateEntityId(undefined, "reconintent"), ...sessionBindings(input.scope), t.payment_case_id, t.idempotency_key, normalized.request_fingerprint, hash, JSON.stringify(t), t.observed_at])
  }

  async commitPage(raw: Page) {
    const input = normalizePage(raw)
    if (input.pageKey.startsWith("window:")) fail("INVALID_INPUT", "Reserved receipt namespace.")
    const hash = fingerprint(input)
    return this.connection.transaction(async tx => {
      await lock(tx, `recon-checkpoint:${scopeKey(input.scope)}`)
      const cp = await first(tx, `SELECT * FROM reconciliation_checkpoint WHERE ${scanWhere} FOR UPDATE`, scanBindings(input.scope))
      if (!cp) fail("PROGRESS_CONFLICT", "Explicit checkpoint initialization required.")
      const receipt = await first(tx, "SELECT * FROM reconciliation_page WHERE checkpoint_id = ? AND page_key = ?", [cp.id, input.pageKey])
      if (receipt) {
        if (receipt.request_fingerprint !== hash) fail("CONTENT_CONFLICT", "Page key already committed with different content/bounds/scope.")
        return { receipt, replayed: true }
      }
      if (!sameTime(cp.created_gte, input.createdGte) || !sameTime(cp.created_lt, input.createdLt)) fail("WINDOW_CONFLICT", "Page window differs from checkpoint.")
      if (cp.revision !== input.expectedRevision || cp.cursor !== input.expectedCursor || cp.page_status !== "ready") fail("PROGRESS_CONFLICT", "Page lost checkpoint ownership/revision/cursor.")
      await this.resultLocks(tx, input.rechecks, input.intents)
      for (const r of input.rechecks) await this.putRecheck(tx, r)
      for (const i of input.intents) await this.putIntent(tx, i)
      // Only after every result is durable in this SAME transaction.
      const updated = await first(tx, `UPDATE reconciliation_checkpoint SET cursor = ?, page_status = ?, revision = revision + 1, last_page_committed_at = now(), completed_at = CASE WHEN ? THEN now() ELSE NULL END, updated_at = now() WHERE id = ? RETURNING revision`, [input.nextCursor, input.complete ? "complete" : "ready", input.complete, cp.id])
      const saved = await first(tx, `INSERT INTO reconciliation_page (id, checkpoint_id, page_key, request_fingerprint, committed_revision, committed_at) VALUES (?, ?, ?, ?, ?, now()) RETURNING *`, [generateEntityId(undefined, "reconpage"), cp.id, input.pageKey, hash, updated.revision])
      return { receipt: saved, replayed: false }
    })
  }

  // Old/asynchronous sessions use this independent atomic primitive; a completed
  // scan cannot remove them. No checkpoint/window needs to be reopened.
  async commitRecheck(raw: Recheck, rawIntents: Intent[] = []) {
    validateRecheck(raw)
    const input: Recheck = { ...raw, scope: { ...raw.scope }, observed_at: new Date(raw.observed_at), next_check_at: raw.next_check_at === null ? null : new Date(raw.next_check_at), first_verified_observed_at: raw.first_verified_observed_at === null ? null : new Date(raw.first_verified_observed_at), verified_success_at: raw.verified_success_at === null ? null : new Date(raw.verified_success_at) }
    const intents = rawIntents.map(i => { const n = normalizeIntent(i); return { scope: n.scope, transition: n.transition } })
    if (intents.some(i => !sameSession(i.scope, input.scope))) fail("SCOPE_CONFLICT", "Recheck intent must address the same session.")
    return this.connection.transaction(async tx => {
      await this.resultLocks(tx, [input], intents)
      const row = await this.putRecheck(tx, input, fingerprint({ input, intents }))
      for (const i of intents) await this.putIntent(tx, i)
      return row
    })
  }

  async dueRechecks(scope: Pick<StripeScope, "stripe_account_id" | "stripe_environment">, dueAt: Date, limit = 100) {
    validateSessionScope({ ...scope, stripe_checkout_session_id: "cs_validation" }); assertDate(dueAt)
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) fail("INVALID_INPUT", "Invalid batch size.")
    return (await this.connection.raw(`SELECT * FROM reconciliation_recheck WHERE ${accountWhere} AND state <> 'terminal' AND next_check_at <= ? ORDER BY next_check_at, id LIMIT ?`, [...accountBindings(scope), dueAt, limit])).rows
  }
  async pendingIntents(scope: Pick<StripeScope, "stripe_account_id" | "stripe_environment">, dueAt: Date, limit = 100) {
    validateSessionScope({ ...scope, stripe_checkout_session_id: "cs_validation" }); assertDate(dueAt)
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000) fail("INVALID_INPUT", "Invalid batch size.")
    const rows = (await this.connection.raw(`SELECT * FROM reconciliation_intent WHERE ${accountWhere} AND state = 'pending' AND next_attempt_at <= ? ORDER BY observed_at, id LIMIT ?`, [...accountBindings(scope), dueAt, limit])).rows
    return rows.map(row => {
      const transition = decodeTransition(row.transition_payload)
      if (transitionFingerprint(transition) !== row.request_fingerprint || fingerprint({ scope: { stripe_account_id: row.stripe_account_id, stripe_environment: row.stripe_environment, stripe_checkout_session_id: row.stripe_checkout_session_id }, transition }) !== row.content_fingerprint) fail("CONTENT_CONFLICT", "Persisted intent integrity mismatch.")
      return { ...row, transition }
    })
  }

  async recordIntentRetry(key: string, expectedAttempts: number, nextAttemptAt: Date, reason: Reason) {
    assertCounter(expectedAttempts); assertDate(nextAttemptAt)
    if (!REASONS.includes(reason)) fail("INVALID_INPUT", "Bounded technical retry reason required.")
    return this.connection.transaction(async tx => {
      const row = await first(tx, "SELECT * FROM reconciliation_intent WHERE idempotency_key = ? FOR UPDATE", [key])
      if (!row || row.state !== "pending" || row.attempts !== expectedAttempts) fail("PROGRESS_CONFLICT", "Intent retry state/attempt changed.")
      // Only retry metadata changes; never key/payload/date/target/fingerprint.
      return first(tx, "UPDATE reconciliation_intent SET attempts = attempts + 1, next_attempt_at = ?, last_reason = ?, updated_at = now() WHERE id = ? RETURNING *", [nextAttemptAt, reason, row.id])
    })
  }

  // Persistence acknowledgement ONLY. Never creates a dossier, executes a
  // transition, computes evidence/grace or calls a remote service.
  async acknowledgeApplied(key: string) {
    return this.connection.transaction(async tx => {
      const row = await first(tx, "SELECT * FROM reconciliation_intent WHERE idempotency_key = ? FOR UPDATE", [key])
      if (!row) fail("NOT_APPLIED", "Intent not found.")
      const history = await first(tx, `SELECT h.id, h.request_fingerprint, c.stripe_account_id, c.stripe_environment, c.stripe_checkout_session_id FROM payment_history_entry h JOIN payment_case c ON c.id = h.payment_case_id WHERE h.idempotency_key = ? AND h.payment_case_id = ?`, [key, row.payment_case_id])
      if (!history) fail("NOT_APPLIED", "No matching committed payment-tracking journal entry.")
      if (history.request_fingerprint !== row.request_fingerprint || !sameSession(history, row)) fail("CONTENT_CONFLICT", "Committed journal does not match immutable intent/scope.")
      if (row.state === "applied") return row
      return first(tx, "UPDATE reconciliation_intent SET state = 'applied', applied_at = now(), history_entry_id = ?, next_attempt_at = NULL, last_reason = NULL, updated_at = now() WHERE id = ? RETURNING *", [history.id, row.id])
    })
  }
}
