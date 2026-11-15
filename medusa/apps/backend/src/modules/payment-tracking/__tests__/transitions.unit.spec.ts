import { type CaseState, type SystemTransition, normalizeTransition, planTransition, transitionFingerprint } from "../transitions"

// Pure contract tests: evidence is fictitious; no Stripe call, DB or auth claim.
const observed = new Date("2026-11-02T12:00:00Z")
const success = new Date("2026-11-01T09:00:00Z")
const initial: CaseState = {
  id: "paycase_fixture", case_status: "not_confirmed", payment_status: "unknown", order_id: null,
  first_verified_observed_at: null, verified_success_at: null, last_inspected_at: null, closed_at: null,
  stripe_payment_intent_id: null, stripe_charge_id: null, stripe_refund_id: null,
}
const observation: SystemTransition = {
  payment_case_id: initial.id, idempotency_key: "observation:fixture", observed_at: observed,
  action: "observe_payment", source: "stripe_api", payment_status: "succeeded",
}
const confirmation: SystemTransition = {
  payment_case_id: initial.id, idempotency_key: "assessment:fixture", observed_at: observed,
  action: "confirm_without_order", grace_elapsed: true, attribution_verified: true, order_absence_verified: true,
}
const confirmed = (): CaseState => planTransition(planTransition(initial, observation), confirmation)

describe("system transition contract", () => {
  it.each(["unpaid", "pending", "expired", "no_payment_required", "failed", "unknown"] as const)("never confirms %s", (payment_status) => {
    const next = planTransition(initial, { ...observation, payment_status })
    expect(next.first_verified_observed_at).toBeNull()
    expect(next.verified_success_at).toBeNull()
    expect(next.case_status).toBe("not_confirmed")
    expect(() => planTransition(next, confirmation)).toThrow("Verified receipt without Order")
  })

  it("separates first observation from success event time, enriching without redating either", () => {
    const first = planTransition(initial, observation)
    expect(first.first_verified_observed_at).toEqual(observed)
    expect(first.verified_success_at).toBeNull()
    expect(first.case_status).toBe("not_confirmed")
    const next = planTransition(first, {
      ...observation, source: "stripe_verified_event", stripe_event_id: "evt_success",
      idempotency_key: "stripe-event:acct_fixture:test:evt_success", observed_at: new Date("2026-11-02T13:00:00Z"), verified_success_at: success,
    })
    expect(next.first_verified_observed_at).toEqual(observed)
    expect(next.verified_success_at).toEqual(success)
    expect(() => planTransition(next, {
      ...observation, source: "stripe_verified_event", stripe_event_id: "evt_conflicting",
      idempotency_key: "stripe-event:acct_fixture:test:evt_conflicting", observed_at: new Date("2026-11-02T14:00:00Z"), verified_success_at: observed,
    })).toThrow("Conflicting verified success time")
  })

  it("requires all confirmation attestations and never clears an investigation", () => {
    for (const field of ["grace_elapsed", "attribution_verified", "order_absence_verified"]) {
      expect(() => normalizeTransition({ ...confirmation, [field]: false } as SystemTransition)).toThrow()
    }
    expect(confirmed().case_status).toBe("confirmed_no_order")
    expect(() => planTransition({ ...confirmed(), order_id: "order_existing" }, confirmation)).toThrow()
    const investigating = planTransition(confirmed(), {
      payment_case_id: initial.id, idempotency_key: "review:fixture", observed_at: observed,
      action: "flag_for_review", reason: "verification_required",
    })
    expect(investigating.closed_at).toBeNull()
    expect(planTransition(investigating, observation).case_status).toBe("investigating")
    expect(() => planTransition(investigating, confirmation)).toThrow("Forbidden system case transition")
  })

  it("can flag uncertainty before receipt, then confirm only after verified receipt and attribution", () => {
    const uncertain = planTransition(initial, {
      payment_case_id: initial.id, idempotency_key: "review:uncertain", observed_at: observed,
      action: "flag_for_review", reason: "attribution_uncertain",
    })
    expect(uncertain.case_status).toBe("attribution_uncertain")
    expect(uncertain.closed_at).toBeNull()
    expect(() => planTransition(uncertain, confirmation)).toThrow()
    expect(planTransition(planTransition(uncertain, observation), confirmation).case_status).toBe("confirmed_no_order")
  })

  it.each(["not_confirmed", "confirmed_no_order", "attribution_uncertain", "investigating"] as const)("resolves %s only with an attributed Order", (case_status) => {
    const result = planTransition({ ...confirmed(), case_status }, {
      payment_case_id: initial.id, idempotency_key: "order:fixture", observed_at: observed,
      action: "order_found", order_id: "order_fixture", attribution_verified: true,
    })
    expect(result).toMatchObject({ case_status: "resolved_order_found", order_id: "order_fixture", closed_at: observed })
    expect(() => planTransition(result, confirmation)).toThrow()
  })

  it("records verified refunds without initiating one or resolving the incident", () => {
    const partial = planTransition(confirmed(), { ...observation, payment_status: "partially_refunded" })
    const refunded = planTransition(partial, { ...observation, payment_status: "refunded", stripe_refund_id: "re_fixture" })
    expect(refunded).toMatchObject({ case_status: "confirmed_no_order", payment_status: "refunded", closed_at: null })
    for (const payment_status of ["unpaid", "pending", "succeeded", "partially_refunded"] as const) {
      expect(() => planTransition(refunded, { ...observation, payment_status })).toThrow("cannot regress")
    }
    expect(() => planTransition(partial, observation)).toThrow("cannot regress")
  })

  it("finding an Order never manufactures payment success", () => {
    const unpaid = planTransition(initial, { ...observation, payment_status: "unpaid" })
    expect(planTransition(unpaid, {
      payment_case_id: initial.id, idempotency_key: "order:unpaid", observed_at: observed,
      action: "order_found", order_id: "order_fixture", attribution_verified: true,
    })).toMatchObject({
      case_status: "resolved_order_found", payment_status: "unpaid", first_verified_observed_at: null, verified_success_at: null,
    })
  })

  it("preserves closed incidents, rejects stale data and conflicting Order/payment references", () => {
    expect(() => planTransition(confirmed(), { ...observation, observed_at: success })).toThrow("predates")
    expect(() => planTransition({ ...confirmed(), stripe_payment_intent_id: "pi_original" }, {
      ...observation, stripe_payment_intent_id: "pi_other",
    })).toThrow("Conflicting stripe_payment_intent_id")
    const closed = { ...confirmed(), case_status: "resolved_order_found" as const, order_id: "order_original", closed_at: observed }
    expect(() => planTransition(closed, {
      payment_case_id: initial.id, idempotency_key: "order:other", observed_at: observed,
      action: "order_found", order_id: "order_other", attribution_verified: true,
    })).toThrow("cannot be replaced")
    expect(planTransition(closed, observation)).toMatchObject({ case_status: "resolved_order_found", closed_at: observed })
    expect(() => planTransition(closed, {
      payment_case_id: initial.id, idempotency_key: "review:closed", observed_at: observed,
      action: "flag_for_review", reason: "verification_required",
    })).toThrow()
  })

  it("rejects human identities, arbitrary statuses/payloads, invalid dates and Checkout creation dates", () => {
    for (const extra of [
      { actor_type: "human", actor_id: "admin_fixture", note: "Human note" }, { actor_id: "admin_fixture" },
      { case_status: "resolved_no_action" }, { action: "resolve_refunded" }, { source: "client" },
      { payment_status: "paid" }, { observed_at: new Date("invalid") },
      { stripe_checkout_created_at: success }, { client_secret: "discard_me" },
      { verified_success_at: success }, // API snapshot is not a successful event timestamp.
      { source: "stripe_verified_event", stripe_event_id: "cs_test_fixture" },
      { source: "stripe_verified_event", stripe_event_id: "evt_fixture", idempotency_key: "cs_test_fixture" },
      { source: "stripe_verified_event", stripe_event_id: "evt_fixture", idempotency_key: "stripe-event:acct_fixture:test:evt_fixture", verified_success_at: new Date("2027-01-01") },
    ]) expect(() => normalizeTransition({ ...observation, ...extra } as SystemTransition)).toThrow()
  })

  it("fingerprints all accepted content independently of property order and optional undefined fields", () => {
    const reversed = Object.fromEntries(Object.entries(observation).reverse()) as SystemTransition
    expect(transitionFingerprint(reversed)).toBe(transitionFingerprint({ ...observation, note: undefined }))
    for (const extra of [{ payment_status: "pending" }, { note: "changed" }, { observed_at: success }, { source: "stripe_verified_event", stripe_event_id: "evt_fixture", idempotency_key: "stripe-event:acct_fixture:test:evt_fixture" }]) {
      expect(transitionFingerprint({ ...observation, ...extra } as SystemTransition)).not.toBe(transitionFingerprint(observation))
    }
    expect(initial.first_verified_observed_at).toBeNull()
    expect(confirmed().first_verified_observed_at).toEqual(observed)
  })
})
