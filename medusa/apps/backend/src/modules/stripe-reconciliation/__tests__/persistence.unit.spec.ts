import { normalizeTransition, transitionFingerprint, type SystemTransition } from "../../payment-tracking/transitions"
import { decodeTransition, fingerprint, normalizeIntent, normalizePage, validateRecheck, validateScanScope, validateWindow, type Page, type Recheck } from "../persistence-contract"
import StripeReconciliationModuleService from "../service"
import { ReconciliationCheckpoint, ReconciliationIntent, ReconciliationRecheck } from "../models/persistence"

const scope = { stripe_account_id: "acct_fixture", stripe_environment: "test" as const, stripe_checkout_session_id: "cs_test_fixture" }
const scan = { stripe_account_id: scope.stripe_account_id, stripe_environment: scope.stripe_environment, direction: "stripe_to_medusa" as const }
const observed = new Date("2026-11-02T12:00:00.123Z")
const transition: SystemTransition = { payment_case_id: "paycase_fixture", idempotency_key: "recon:fixture", action: "observe_payment", source: "stripe_api", payment_status: "succeeded", observed_at: observed }
const recheck = (): Recheck => ({ scope: { ...scope }, expectedRevision: 0, state: "pending", next_check_at: new Date(observed.getTime() + 1000), attempts: 0, observed_at: new Date(observed), reason: "async_pending", first_verified_observed_at: null, first_verified_source: null, verified_success_at: null, success_event_id: null })
const page = (): Page => ({ scope: { ...scan }, pageKey: "page:fixture", createdGte: new Date("2026-11-01T00:00:00Z"), createdLt: new Date("2026-11-02T00:00:00Z"), expectedRevision: 0, expectedCursor: null, nextCursor: "cs_test_next", complete: false, rechecks: [recheck()], intents: [{ scope: { ...scope }, transition: { ...transition, observed_at: new Date(observed) } }] })

describe("R4 persistence contracts (no database or network)", () => {
  it("requires actual account/mode/direction and explicit whole-second half-open bounds", () => {
    expect(() => validateScanScope(scan)).not.toThrow()
    for (const patch of [{ stripe_account_id: "platform" }, { stripe_environment: "live" }, { direction: "both" }, { direction: undefined }]) expect(() => validateScanScope({ ...scan, ...patch } as typeof scan)).toThrow()
    for (const window of [{ createdGte: undefined, createdLt: observed }, { createdGte: observed, createdLt: observed }, { createdGte: new Date("invalid"), createdLt: observed }, { createdGte: new Date("2026-11-01T00:00:00.001Z"), createdLt: observed }]) expect(() => validateWindow(window as any)).toThrow()
  })

  it("persists the full normalized contract with action, proof flags, key and stable observation time", () => {
    const inputs: SystemTransition[] = [transition,
      { payment_case_id: "paycase_fixture", idempotency_key: "review:fixture", observed_at: observed, action: "flag_for_review", reason: "verification_required" },
      { payment_case_id: "paycase_fixture", idempotency_key: "assessment:fixture", observed_at: observed, action: "confirm_without_order", grace_elapsed: true, attribution_verified: true, order_absence_verified: true },
      { payment_case_id: "paycase_fixture", idempotency_key: "order:fixture", observed_at: observed, action: "order_found", order_id: "order_fixture", attribution_verified: true },
    ]
    for (const input of inputs) {
      const normalized = normalizeIntent({ scope, transition: input })
      const decoded = decodeTransition(JSON.parse(JSON.stringify(normalized.transition)))
      expect(decoded).toEqual(normalizeTransition(input))
      expect(decoded.action).toBe(input.action)
      expect(normalized.request_fingerprint).toBe(transitionFingerprint(decoded))
    }
  })

  it("keeps verified success-event time distinct from first observation and never derives either from session creation", () => {
    const success = new Date("2026-10-01T08:00:00Z")
    const t = { ...transition, source: "stripe_verified_event", idempotency_key: "stripe-event:acct_fixture:test:evt_fixture", stripe_event_id: "evt_fixture", verified_success_at: success } as SystemTransition
    const normalized = normalizeIntent({ scope, transition: t })
    expect(decodeTransition(JSON.parse(JSON.stringify(normalized.transition)))).toMatchObject({ observed_at: observed, verified_success_at: success })
    expect(normalizeIntent({ scope, transition }).transition).not.toHaveProperty("verified_success_at")
    expect(() => normalizeIntent({ scope, transition: { ...transition, created: 100 } as any })).toThrow()
    expect(() => normalizeIntent({ scope: { ...scope, stripe_environment: "production" }, transition: t })).toThrow(expect.objectContaining({ code: "SCOPE_CONFLICT" }))
    expect(() => normalizeIntent({ scope, transition: { ...transition, verified_success_at: success } as any })).toThrow()
  })

  it("rejects payloads, PII-like free text, unknown fields and unsupported evidence", () => {
    for (const patch of [{ stripe_payload: {} }, { client_secret: "fixture" }, { actor_id: "fixture" }, { note: "contact@example.invalid" }, { note: "some free text" }, { proof: { raw: "fixture" } }]) expect(() => normalizeIntent({ scope, transition: { ...transition, ...patch } as any })).toThrow()
    expect(() => normalizeIntent({ scope, transition: { ...transition, note: "source_unavailable" } })).not.toThrow()
    expect(() => normalizeIntent({ scope: { ...scope, email: "fixture" } as any, transition })).toThrow()
  })

  it("snapshots caller-owned page data before asynchronous work and canonicalizes fingerprints", () => {
    const raw = page()
    const saved = normalizePage(raw)
    const before = fingerprint(saved)
    raw.createdGte.setUTCFullYear(2030)
    raw.intents[0].transition.observed_at.setUTCFullYear(2030)
    raw.rechecks[0].scope.stripe_checkout_session_id = "cs_changed"
    expect(fingerprint(saved)).toBe(before)
    expect(fingerprint({ b: 2, a: observed })).toBe(fingerprint({ a: new Date(observed), b: 2 }))
    expect(transitionFingerprint({ ...transition, observed_at: new Date(observed.getTime() + 1) })).not.toBe(transitionFingerprint(transition))
  })

  it("rejects cross-account/mode results, duplicate items, nonadvancing cursors and false completion", () => {
    const bad: Page[] = []
    let p = page(); p.rechecks[0].scope.stripe_account_id = "acct_other"; bad.push(p)
    p = page(); p.intents[0].scope.stripe_environment = "production"; bad.push(p)
    p = page(); p.rechecks.push(recheck()); bad.push(p)
    p = page(); p.intents.push(p.intents[0]); bad.push(p)
    bad.push({ ...page(), nextCursor: null }, { ...page(), expectedCursor: "cs_same", nextCursor: "cs_same" }, { ...page(), complete: true })
    for (const input of bad) expect(() => normalizePage(input)).toThrow()
    expect(() => normalizePage({ ...page(), complete: true, nextCursor: null })).not.toThrow()
  })

  it("requires explicit recheck schedule and independent verified temporal provenance", () => {
    for (const patch of [{ state: "terminal" }, { next_check_at: null }, { reason: "raw API error" }, { attempts: -1 }, { first_verified_observed_at: observed }, { verified_success_at: observed, success_event_id: "evt_fixture" }, { success_event_id: "evt_fixture" }]) expect(() => validateRecheck({ ...recheck(), ...patch } as any)).toThrow()
    expect(() => validateRecheck({ ...recheck(), state: "terminal", next_check_at: null, reason: "resolved", first_verified_observed_at: observed, first_verified_source: "stripe_api", verified_success_at: new Date("2026-11-01T00:00:00Z"), success_event_id: "evt_fixture" })).not.toThrow()
  })

  it("uses permanent scoped unique indexes and does not introduce raw bodies/creation-time fallback", () => {
    expect(ReconciliationCheckpoint.parse().indexes).toContainEqual(expect.objectContaining({ unique: true, on: ["stripe_account_id", "stripe_environment", "direction"], where: undefined }))
    expect(ReconciliationRecheck.parse().indexes).toContainEqual(expect.objectContaining({ unique: true, on: ["stripe_account_id", "stripe_environment", "stripe_checkout_session_id"], where: undefined }))
    expect(ReconciliationIntent.parse().indexes).toContainEqual(expect.objectContaining({ unique: true, on: ["idempotency_key"], where: undefined }))
    for (const m of [ReconciliationCheckpoint, ReconciliationRecheck, ReconciliationIntent]) {
      expect(m.schema).not.toHaveProperty("stripe_payload")
      expect(m.schema).not.toHaveProperty("stripe_checkout_created_at")
    }
  })

  it("blocks generated writes so neither progress nor immutable intentions can bypass primitives", async () => {
    const service = Object.create(StripeReconciliationModuleService.prototype)
    for (const suffix of ["ReconciliationCheckpoints", "ReconciliationPages", "ReconciliationRechecks", "ReconciliationIntents"]) {
      for (const verb of ["create", "update", "delete", "softDelete", "restore"]) await expect(service[`${verb}${suffix}`]({})).rejects.toThrow("Use reconciliation persistence primitives")
    }
  })
})
