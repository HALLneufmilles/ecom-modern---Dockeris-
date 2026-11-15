import { createHash } from "crypto"
import { validateStripeScope, type StripeScope } from "../payment-tracking/schema"
import { normalizeTransition, transitionFingerprint, type SystemTransition } from "../payment-tracking/transitions"

export const DIRECTIONS = ["stripe_to_medusa", "medusa_to_stripe"] as const
export const RECHECK_STATES = ["pending", "verification_required", "terminal"] as const
export const REASONS = ["async_pending", "verification_required", "source_unavailable", "correlation_incomplete", "transition_rejected", "retry_required", "resolved"] as const
export type ScanScope = Omit<StripeScope, "stripe_checkout_session_id"> & { direction: typeof DIRECTIONS[number] }
export type Window = { createdGte: Date; createdLt: Date }
export type Reason = typeof REASONS[number]
export type Recheck = {
  scope: StripeScope
  expectedRevision: number // 0 = absent; every successful write increments it
  state: typeof RECHECK_STATES[number]
  next_check_at: Date | null
  attempts: number // initial discovery = 0; a subsequent observation = previous + 1
  observed_at: Date
  reason: Reason
  first_verified_observed_at: Date | null
  first_verified_source: "stripe_api" | "stripe_verified_event" | null
  verified_success_at: Date | null
  success_event_id: string | null
}
export type Intent = { scope: StripeScope; transition: SystemTransition }
export type Page = Window & {
  scope: ScanScope
  pageKey: string
  expectedRevision: number
  expectedCursor: string | null
  nextCursor: string | null
  complete: boolean
  rechecks: Recheck[]
  intents: Intent[]
}

export class ReconciliationPersistenceError extends Error {
  constructor(public readonly code: "INVALID_INPUT" | "SCOPE_CONFLICT" | "WINDOW_CONFLICT" | "PROGRESS_CONFLICT" | "CONTENT_CONFLICT" | "NOT_APPLIED", message: string) {
    super(message)
    this.name = "ReconciliationPersistenceError"
  }
}
export const fail = (code: ReconciliationPersistenceError["code"], message: string): never => { throw new ReconciliationPersistenceError(code, message) }
export const assertDate = (date: unknown): void => {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) fail("INVALID_INPUT", "Explicit valid Date required.")
}
export const assertCounter = (value: number): void => {
  if (!Number.isSafeInteger(value) || value < 0 || value > 2147483646) fail("INVALID_INPUT", "Invalid revision/attempt count.")
}
const exact = (value: object, keys: string[]) => {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(k => !keys.includes(k))) fail("INVALID_INPUT", "Unsupported persistence field.")
}
export const validateSessionScope = (scope: StripeScope): void => {
  exact(scope, ["stripe_account_id", "stripe_environment", "stripe_checkout_session_id"])
  validateStripeScope(scope)
}
export const validateScanScope = (scope: ScanScope): void => {
  exact(scope, ["stripe_account_id", "stripe_environment", "direction"])
  validateStripeScope({ stripe_account_id: scope.stripe_account_id, stripe_environment: scope.stripe_environment, stripe_checkout_session_id: "cs_validation" })
  if (!DIRECTIONS.includes(scope.direction)) fail("INVALID_INPUT", "Explicit scan direction required.")
}
export const validateWindow = (window: Window): void => {
  for (const date of [window.createdGte, window.createdLt]) {
    assertDate(date)
    if (date.getTime() < 0 || date.getMilliseconds() !== 0) fail("INVALID_INPUT", "Window bounds must be nonnegative whole UTC seconds.")
  }
  if (window.createdGte >= window.createdLt) fail("INVALID_INPUT", "Expected half-open nonempty window.")
}
export const validateCursor = (cursor: string | null, direction: ScanScope["direction"]): void => {
  if (cursor !== null && (typeof cursor !== "string" || !(direction === "stripe_to_medusa" ? /^cs_[A-Za-z0-9_]{1,197}$/ : /^[A-Za-z0-9_:-]{1,200}$/).test(cursor))) fail("INVALID_INPUT", "Technical cursor required.")
}
export const sameAccount = (a: Omit<StripeScope, "stripe_checkout_session_id">, b: Omit<StripeScope, "stripe_checkout_session_id">): boolean => a.stripe_account_id === b.stripe_account_id && a.stripe_environment === b.stripe_environment
export const sameSession = (a: StripeScope, b: StripeScope): boolean => sameAccount(a, b) && a.stripe_checkout_session_id === b.stripe_checkout_session_id
export const scopeKey = (scope: ScanScope | StripeScope): string => JSON.stringify([scope.stripe_account_id, scope.stripe_environment, "direction" in scope ? scope.direction : scope.stripe_checkout_session_id])
const canonical = (value: unknown): unknown => value instanceof Date ? value.toISOString()
  : Array.isArray(value) ? value.map(canonical)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, canonical(v)])) : value
export const fingerprint = (value: unknown): string => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex")

export function normalizeIntent(input: Intent) {
  exact(input, ["scope", "transition"])
  validateSessionScope(input.scope)
  const transition = normalizeTransition(input.transition)
  if (!/^paycase_[A-Za-z0-9_]{1,200}$/.test(transition.payment_case_id)) fail("INVALID_INPUT", "A stable existing or reserved paycase_* ID is required.")
  // Technical codes only in R4; no free-text notes, errors, Stripe bodies or PII.
  if (transition.note !== undefined && !/^[a-z][a-z0-9_]{0,79}$/.test(transition.note)) fail("INVALID_INPUT", "Only a bounded technical note code is accepted.")
  if (transition.action === "observe_payment" && transition.source === "stripe_verified_event"
    && transition.idempotency_key !== `stripe-event:${input.scope.stripe_account_id}:${input.scope.stripe_environment}:${transition.stripe_event_id}`) fail("SCOPE_CONFLICT", "Verified event key does not match intent scope.")
  return { scope: { ...input.scope }, transition, request_fingerprint: transitionFingerprint(transition) }
}
export function decodeTransition(payload: Record<string, unknown>): SystemTransition {
  return normalizeTransition({ ...payload, observed_at: new Date(payload.observed_at as string),
    ...(payload.verified_success_at !== undefined ? { verified_success_at: new Date(payload.verified_success_at as string) } : {}) } as SystemTransition)
}
export function validateRecheck(input: Recheck): void {
  exact(input, ["scope", "expectedRevision", "state", "next_check_at", "attempts", "observed_at", "reason", "first_verified_observed_at", "first_verified_source", "verified_success_at", "success_event_id"])
  validateSessionScope(input.scope)
  assertCounter(input.expectedRevision); assertCounter(input.attempts); assertDate(input.observed_at)
  if (!RECHECK_STATES.includes(input.state) || !REASONS.includes(input.reason)
    || (input.state === "terminal") !== (input.next_check_at === null)) fail("INVALID_INPUT", "Invalid recheck state/reason/schedule.")
  if (input.next_check_at !== null) assertDate(input.next_check_at)
  if (input.first_verified_observed_at !== null) {
    assertDate(input.first_verified_observed_at)
    if (input.first_verified_observed_at > input.observed_at || !["stripe_api", "stripe_verified_event"].includes(input.first_verified_source!)) fail("INVALID_INPUT", "Invalid first verified observation provenance.")
  } else if (input.first_verified_source !== null) fail("INVALID_INPUT", "Observation source requires its date.")
  if (input.verified_success_at !== null) {
    assertDate(input.verified_success_at)
    if (!input.first_verified_observed_at || input.verified_success_at > input.observed_at || !/^evt_[A-Za-z0-9_]+$/.test(input.success_event_id!)) fail("INVALID_INPUT", "Success time requires independently verified event provenance.")
  } else if (input.success_event_id !== null) fail("INVALID_INPUT", "Success event requires its date.")
}
export function normalizePage(input: Page): Page {
  exact(input, ["scope", "createdGte", "createdLt", "pageKey", "expectedRevision", "expectedCursor", "nextCursor", "complete", "rechecks", "intents"])
  validateScanScope(input.scope); validateWindow(input); assertCounter(input.expectedRevision)
  validateCursor(input.expectedCursor, input.scope.direction); validateCursor(input.nextCursor, input.scope.direction)
  if (!/^[A-Za-z0-9:_./-]{1,200}$/.test(input.pageKey) || typeof input.complete !== "boolean"
    || (input.complete ? input.nextCursor !== null : input.nextCursor === null || input.nextCursor === input.expectedCursor)
    || !Array.isArray(input.rechecks) || !Array.isArray(input.intents)) fail("INVALID_INPUT", "Invalid page identity/progression/results.")
  const sessions = new Set<string>()
  const keys = new Set<string>()
  for (const recheck of input.rechecks) {
    validateRecheck(recheck)
    if (!sameAccount(input.scope, recheck.scope)) fail("SCOPE_CONFLICT", "Page recheck scope mismatch.")
    const key = scopeKey(recheck.scope)
    if (sessions.has(key)) fail("CONTENT_CONFLICT", "Duplicate session within page.")
    sessions.add(key)
  }
  const intents = input.intents.map(intent => {
    const normalized = normalizeIntent(intent)
    if (!sameAccount(input.scope, normalized.scope)) fail("SCOPE_CONFLICT", "Page intent scope mismatch.")
    if (keys.has(normalized.transition.idempotency_key)) fail("CONTENT_CONFLICT", "Duplicate intent key within page.")
    keys.add(normalized.transition.idempotency_key)
    return { scope: normalized.scope, transition: normalized.transition }
  })
  // Snapshot caller-owned dates/arrays before entering any asynchronous transaction.
  const detached = JSON.parse(JSON.stringify({ ...input, intents }))
  return { ...detached, createdGte: new Date(detached.createdGte), createdLt: new Date(detached.createdLt),
    rechecks: detached.rechecks.map((r: Recheck) => ({ ...r, observed_at: new Date(r.observed_at), next_check_at: r.next_check_at === null ? null : new Date(r.next_check_at), first_verified_observed_at: r.first_verified_observed_at === null ? null : new Date(r.first_verified_observed_at), verified_success_at: r.verified_success_at === null ? null : new Date(r.verified_success_at) })),
    intents: detached.intents.map((i: { scope: StripeScope; transition: Record<string, unknown> }) => ({ scope: i.scope, transition: decodeTransition(i.transition) })) }
}
