import { model } from "@medusajs/framework/utils"
import { CASE_STATUSES, PAYMENT_STATUSES, STRIPE_ENVIRONMENTS } from "../schema"
import PaymentHistoryEntry from "./payment-history-entry"

const PaymentCase = model.define("payment_case", {
  id: model.id({ prefix: "paycase" }).primaryKey(),
  stripe_account_id: model.text(),
  stripe_environment: model.enum(STRIPE_ENVIRONMENTS),
  stripe_checkout_session_id: model.text(),
  // External module references deliberately have no FK: orphan sessions are valid.
  cart_id: model.text().nullable(),
  payment_collection_id: model.text().nullable(),
  payment_session_id: model.text().nullable(),
  order_id: model.text().nullable(),
  amount_minor: model.number().nullable(),
  currency_code: model.text().nullable(),
  stripe_payment_intent_id: model.text().nullable(),
  stripe_charge_id: model.text().nullable(),
  stripe_refund_id: model.text().nullable(),
  payment_status: model.enum(PAYMENT_STATUSES).default("unknown"),
  case_status: model.enum(CASE_STATUSES).default("not_confirmed"),
  // Both describe VERIFIED success. Neither is Checkout creation time.
  verified_success_at: model.dateTime().nullable(),
  first_verified_observed_at: model.dateTime().nullable(),
  last_inspected_at: model.dateTime().nullable(),
  closed_at: model.dateTime().nullable(),
  history: model.hasMany(() => PaymentHistoryEntry, { mappedBy: "payment_case" }),
}).indexes([
  {
    name: "IDX_payment_case_stripe_scope_unique",
    on: ["stripe_account_id", "stripe_environment", "stripe_checkout_session_id"],
    unique: true,
    // Deduplication survives soft deletion as well as closure.
    where: null,
  },
  { name: "IDX_payment_case_inspection", on: ["case_status", "last_inspected_at"] },
  { name: "IDX_payment_case_cart", on: ["cart_id"] },
  { name: "IDX_payment_case_order", on: ["order_id"] },
]).checks([
  { name: "CHK_payment_case_scope", expression: "stripe_account_id ~ '^acct_[A-Za-z0-9]+$' AND stripe_checkout_session_id ~ '^cs_[A-Za-z0-9_]+$'" },
  { name: "CHK_payment_case_amount", expression: "amount_minor IS NULL OR amount_minor >= 0" },
  { name: "CHK_payment_case_currency", expression: "(amount_minor IS NULL OR currency_code IS NOT NULL) AND (currency_code IS NULL OR currency_code ~ '^[a-z]{3}$')" },
  { name: "CHK_payment_case_success", expression: "(payment_status IN ('succeeded', 'partially_refunded', 'refunded')) = (first_verified_observed_at IS NOT NULL) AND (verified_success_at IS NULL OR first_verified_observed_at IS NOT NULL)" },
  { name: "CHK_payment_case_no_order", expression: "case_status <> 'confirmed_no_order' OR (order_id IS NULL AND first_verified_observed_at IS NOT NULL)" },
  { name: "CHK_payment_case_closed", expression: "(case_status IN ('resolved_order_found', 'resolved_refunded', 'resolved_no_action')) = (closed_at IS NOT NULL)" },
  { name: "CHK_payment_case_resolution", expression: "(case_status <> 'resolved_order_found' OR order_id IS NOT NULL) AND (case_status <> 'resolved_refunded' OR payment_status = 'refunded')" },
  // No purge/soft-delete primitive, including for closed cases: retention is undecided.
  { name: "CHK_payment_case_retained", expression: "deleted_at IS NULL" },
])

export default PaymentCase
