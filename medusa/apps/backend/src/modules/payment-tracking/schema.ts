// These are stored discriminants, not a transition engine. In particular,
// unpaid/expired/pending/no_payment_required never mean that funds were received.
export const PAYMENT_STATUSES = [
  "unknown", "unpaid", "expired", "pending", "no_payment_required",
  "succeeded", "partially_refunded", "refunded", "failed",
] as const

export const CASE_STATUSES = [
  "not_confirmed", "confirmed_no_order", "attribution_uncertain", "investigating",
  "resolved_order_found", "resolved_refunded", "resolved_no_action",
] as const

export const STRIPE_ENVIRONMENTS = ["test", "production"] as const
export const HISTORY_KINDS = ["system_observation", "human_intervention", "transition"] as const

export type PaymentStatus = typeof PAYMENT_STATUSES[number]
export type CaseStatus = typeof CASE_STATUSES[number]

export type StripeScope = {
  stripe_account_id: string
  stripe_environment: typeof STRIPE_ENVIRONMENTS[number]
  stripe_checkout_session_id: string
}

export function validateStripeScope(scope: StripeScope): void {
  // The caller must supply the actual account ID; no platform/account fallback.
  if (!/^acct_[A-Za-z0-9]+$/.test(scope.stripe_account_id)
    || !STRIPE_ENVIRONMENTS.includes(scope.stripe_environment)
    || !/^cs_[A-Za-z0-9_]+$/.test(scope.stripe_checkout_session_id)) {
    throw new Error("An explicit Stripe account, environment and Checkout Session are required.")
  }
}
