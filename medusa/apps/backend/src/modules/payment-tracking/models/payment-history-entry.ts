import { model } from "@medusajs/framework/utils"
import { CASE_STATUSES, HISTORY_KINDS, PAYMENT_STATUSES } from "../schema"
import PaymentCase from "./payment-case"

const PaymentHistoryEntry = model.define("payment_history_entry", {
  id: model.id({ prefix: "payhist" }).primaryKey(),
  payment_case: model.belongsTo(() => PaymentCase, { mappedBy: "history" }),
  idempotency_key: model.text(),
  request_fingerprint: model.text(),
  transition_action: model.enum(["observe_payment", "flag_for_review", "confirm_without_order", "order_found"]),
  observation_source: model.enum(["stripe_api", "stripe_verified_event", "medusa_order", "system_assessment"]),
  kind: model.enum(HISTORY_KINDS),
  occurred_at: model.dateTime(),
  actor_type: model.enum(["system", "human"]),
  // Opaque authenticated principal reference, to be wired to Admin later.
  actor_id: model.text().nullable(),
  note: model.text().nullable(),
  previous_case_status: model.enum(CASE_STATUSES).nullable(),
  new_case_status: model.enum(CASE_STATUSES),
  previous_payment_status: model.enum(PAYMENT_STATUSES).nullable(),
  new_payment_status: model.enum(PAYMENT_STATUSES),
  // Allowlisted references only: no Stripe payload, client secret or customer PII.
  stripe_event_id: model.text().nullable(),
  stripe_payment_intent_id: model.text().nullable(),
  stripe_charge_id: model.text().nullable(),
  stripe_refund_id: model.text().nullable(),
}).indexes([
  { name: "IDX_payment_history_idempotency", on: ["idempotency_key"], unique: true, where: null },
  { name: "IDX_payment_history_case_date", on: ["payment_case_id", "occurred_at", "id"], where: null },
]).checks([
  { name: "CHK_payment_history_idempotency", expression: "idempotency_key ~ '^[A-Za-z0-9:_./-]{1,200}$' AND request_fingerprint ~ '^[a-f0-9]{64}$'" },
  { name: "CHK_payment_history_actor", expression: "(actor_type = 'system' AND actor_id IS NULL) OR (actor_type = 'human' AND actor_id IS NOT NULL AND length(btrim(actor_id)) > 0 AND note IS NOT NULL AND length(btrim(note)) > 0)" },
  { name: "CHK_payment_history_kind", expression: "(kind <> 'system_observation' OR actor_type = 'system') AND (kind <> 'human_intervention' OR actor_type = 'human')" },
  { name: "CHK_payment_history_previous", expression: "(previous_case_status IS NULL) = (previous_payment_status IS NULL)" },
  { name: "CHK_payment_history_retained", expression: "deleted_at IS NULL" },
])

export default PaymentHistoryEntry
