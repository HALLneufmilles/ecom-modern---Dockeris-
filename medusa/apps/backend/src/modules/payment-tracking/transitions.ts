import { createHash } from "crypto";
import { type CaseStatus, type PaymentStatus, PAYMENT_STATUSES } from "./schema";

// Trusted backend contract only. The caller verifies Stripe/Medusa evidence;
// booleans below are attestations, never client authentication or a timer job.
export type SystemTransition = {
  payment_case_id: string;
  idempotency_key: string; // globally namespaced business key, stable across retries
  observed_at: Date;
  note?: string;
} & (
  | {
      action: "observe_payment";
      source: "stripe_api" | "stripe_verified_event";
      payment_status: PaymentStatus;
      stripe_event_id?: string;
      verified_success_at?: Date; // verified successful-payment event time ONLY
      stripe_payment_intent_id?: string;
      stripe_charge_id?: string;
      stripe_refund_id?: string;
    }
  | { action: "flag_for_review"; reason: "attribution_uncertain" | "verification_required" }
  | {
      action: "confirm_without_order";
      grace_elapsed: true;
      attribution_verified: true;
      order_absence_verified: true;
    }
  | { action: "order_found"; order_id: string; attribution_verified: true }
);

export type CaseState = {
  id: string;
  payment_status: PaymentStatus;
  case_status: CaseStatus;
  order_id: string | null;
  verified_success_at: Date | null;
  first_verified_observed_at: Date | null;
  last_inspected_at: Date | null;
  closed_at: Date | null;
  stripe_payment_intent_id: string | null;
  stripe_charge_id: string | null;
  stripe_refund_id: string | null;
};

export class PaymentTransitionError extends Error {
  constructor(
    public readonly code: "INVALID_TRANSITION" | "IDEMPOTENCY_CONFLICT" | "STALE_OBSERVATION",
    message: string
  ) {
    super(message);
    this.name = "PaymentTransitionError";
  }
}

const invalid = (message: string): never => {
  throw new PaymentTransitionError("INVALID_TRANSITION", message);
};
const validDate = (value: unknown): value is Date => value instanceof Date && Number.isFinite(value.getTime());
const receipt = (status: PaymentStatus) => ["succeeded", "partially_refunded", "refunded"].includes(status);
const closed = (status: CaseStatus) => status.startsWith("resolved_");

// Explicit graph: observation never silently closes an incident. Only an
// attributed Order can resolve it automatically. Refund/no-action resolutions
// and any human intervention remain unavailable in this sequence.
const systemEdges: Record<CaseStatus, readonly CaseStatus[]> = {
  not_confirmed: ["attribution_uncertain", "investigating", "confirmed_no_order", "resolved_order_found"],
  confirmed_no_order: ["attribution_uncertain", "investigating", "resolved_order_found"],
  attribution_uncertain: ["investigating", "confirmed_no_order", "resolved_order_found"],
  investigating: ["resolved_order_found"],
  resolved_order_found: [],
  resolved_refunded: [],
  resolved_no_action: []
};

export function normalizeTransition(input: SystemTransition): SystemTransition {
  if (!input || typeof input !== "object") invalid("A system transition is required.");
  const fields = {
    observe_payment: [
      "source",
      "payment_status",
      "stripe_event_id",
      "verified_success_at",
      "stripe_payment_intent_id",
      "stripe_charge_id",
      "stripe_refund_id"
    ],
    flag_for_review: ["reason"],
    confirm_without_order: ["grace_elapsed", "attribution_verified", "order_absence_verified"],
    order_found: ["order_id", "attribution_verified"]
  };
  if (!Object.prototype.hasOwnProperty.call(fields, input.action)) invalid("Unknown system action.");
  // const allowed = ["payment_case_id", "idempotency_key", "observed_at", "note", ...fields[input.action]]
  const allowed = ["payment_case_id", "idempotency_key", "observed_at", "note", "action", ...fields[input.action]];

  if (Object.keys(input).some((key) => !allowed.includes(key)))
    invalid("Unsupported field (human identity/payloads are forbidden).");
  if (
    typeof input.payment_case_id !== "string" ||
    !input.payment_case_id.trim() ||
    typeof input.idempotency_key !== "string" ||
    !/^[A-Za-z0-9:_./-]{1,200}$/.test(input.idempotency_key) ||
    !validDate(input.observed_at) ||
    (input.note !== undefined && (typeof input.note !== "string" || input.note.length > 2000))
  ) {
    invalid("Invalid case ID, idempotency key, observation date or note.");
  }
  if (input.action !== "observe_payment" && input.idempotency_key.startsWith("stripe-event:"))
    invalid("The stripe-event namespace is reserved for verified events.");
  if (input.action === "observe_payment") {
    if (
      !["stripe_api", "stripe_verified_event"].includes(input.source) ||
      !PAYMENT_STATUSES.includes(input.payment_status)
    )
      invalid("A verified Stripe source and known payment status are required.");
    for (const [field, prefix] of [
      ["stripe_event_id", "evt"],
      ["stripe_payment_intent_id", "pi"],
      ["stripe_charge_id", "ch"],
      ["stripe_refund_id", "re"]
    ] as const) {
      if (
        input[field] !== undefined &&
        (typeof input[field] !== "string" || !new RegExp(`^${prefix}_[A-Za-z0-9_]+$`).test(input[field]!))
      )
        invalid(`Invalid ${field}.`);
    }
    if (
      input.source === "stripe_verified_event" &&
      (!input.stripe_event_id ||
        !/^stripe-event:acct_[A-Za-z0-9]+:(test|production):evt_[A-Za-z0-9_]+$/.test(input.idempotency_key) ||
        !input.idempotency_key.endsWith(`:${input.stripe_event_id}`))
    ) {
      invalid(
        "A verified event requires its evt_* ID and stable stripe-event:acct_*:environment:evt_* key, never a Checkout Session ID."
      );
    }
    if (input.source !== "stripe_verified_event" && input.idempotency_key.startsWith("stripe-event:"))
      invalid("The stripe-event namespace is reserved for verified events.");
    if (
      input.verified_success_at !== undefined &&
      (!validDate(input.verified_success_at) ||
        !receipt(input.payment_status) ||
        !input.stripe_event_id ||
        input.source !== "stripe_verified_event" ||
        input.verified_success_at > input.observed_at)
    )
      invalid("Success time must come from a verified successful-payment event, at or before observation.");
  } else if (input.action === "flag_for_review") {
    if (!["attribution_uncertain", "verification_required"].includes(input.reason))
      invalid("A review reason is required.");
  } else if (input.action === "confirm_without_order") {
    if (input.grace_elapsed !== true || input.attribution_verified !== true || input.order_absence_verified !== true)
      invalid("Confirmation requires grace, attribution and verified absence of Order.");
  } else if (
    typeof input.order_id !== "string" ||
    !/^order_[A-Za-z0-9_]+$/.test(input.order_id) ||
    input.attribution_verified !== true
  ) {
    invalid("An attributed Medusa Order is required.");
  }
  // Drop undefined optional fields and detach Dates from caller-owned objects.
  return Object.fromEntries(
    Object.entries(input)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, value instanceof Date ? new Date(value) : value])
  ) as SystemTransition;
}

export function transitionFingerprint(input: SystemTransition): string {
  const normalized = normalizeTransition(input);
  const canonical = Object.fromEntries(Object.entries(normalized).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return createHash("sha256")
    .update(JSON.stringify({ version: 1, ...canonical }))
    .digest("hex");
}

export function planTransition(current: CaseState, raw: SystemTransition): CaseState {
  const input = normalizeTransition(raw);
  if (current.id !== input.payment_case_id) invalid("Case identity mismatch.");
  if (current.last_inspected_at && input.observed_at < new Date(current.last_inspected_at)) {
    throw new PaymentTransitionError("STALE_OBSERVATION", "Observation predates the last accepted inspection.");
  }
  const next = { ...current, last_inspected_at: input.observed_at };
  if (input.action === "observe_payment") {
    if (
      (receipt(current.payment_status) && !receipt(input.payment_status)) ||
      (current.payment_status === "partially_refunded" && input.payment_status === "succeeded") ||
      (current.payment_status === "refunded" && input.payment_status !== "refunded")
    )
      invalid("Verified receipt/refund evidence cannot regress.");
    next.payment_status = input.payment_status;
    if (receipt(input.payment_status)) next.first_verified_observed_at ??= input.observed_at;
    if (input.verified_success_at) {
      if (
        current.verified_success_at &&
        new Date(current.verified_success_at).getTime() !== input.verified_success_at.getTime()
      )
        invalid("Conflicting verified success time.");
      next.verified_success_at = input.verified_success_at;
    }
    for (const field of ["stripe_payment_intent_id", "stripe_charge_id", "stripe_refund_id"] as const) {
      if (input[field] !== undefined) {
        if (field !== "stripe_refund_id" && current[field] && current[field] !== input[field])
          invalid(`Conflicting ${field}.`);
        next[field] = input[field]!;
      }
    }
  } else if (input.action === "flag_for_review") {
    next.case_status = input.reason === "attribution_uncertain" ? "attribution_uncertain" : "investigating";
  } else if (input.action === "confirm_without_order") {
    if (!receipt(current.payment_status) || !current.first_verified_observed_at || current.order_id)
      invalid("Verified receipt without Order is required.");
    next.case_status = "confirmed_no_order";
  } else {
    if (current.order_id && current.order_id !== input.order_id)
      invalid("An existing Order attribution cannot be replaced.");
    next.order_id = input.order_id;
    next.case_status = "resolved_order_found";
    next.closed_at ??= input.observed_at;
  }
  if (next.case_status !== current.case_status && !systemEdges[current.case_status]?.includes(next.case_status))
    invalid("Forbidden system case transition.");
  if (
    closed(current.case_status) &&
    input.action !== "observe_payment" &&
    !(
      input.action === "order_found" &&
      current.case_status === "resolved_order_found" &&
      current.order_id === input.order_id
    )
  )
    invalid("Closed cases cannot be reopened/resolved by this system action.");
  if (
    receipt(next.payment_status) !== Boolean(next.first_verified_observed_at) ||
    (next.verified_success_at && !next.first_verified_observed_at) ||
    (next.case_status === "confirmed_no_order" && (next.order_id || !next.first_verified_observed_at)) ||
    closed(next.case_status) !== Boolean(next.closed_at) ||
    (next.case_status === "resolved_order_found" && !next.order_id) ||
    (next.case_status === "resolved_refunded" && next.payment_status !== "refunded")
  )
    invalid("Payment case invariant violated.");
  return next;
}
