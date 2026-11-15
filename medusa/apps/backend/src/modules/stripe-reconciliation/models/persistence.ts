import { model } from "@medusajs/framework/utils"
import { DIRECTIONS, REASONS, RECHECK_STATES } from "../persistence-contract"

const account = () => ({ stripe_account_id: model.text(), stripe_environment: model.enum(["test", "production"]) })
const session = () => ({ ...account(), stripe_checkout_session_id: model.text() })
const retained = (name: string) => ({ name, expression: "deleted_at IS NULL" })
export const accountCheck = "stripe_account_id ~ '^acct_[A-Za-z0-9]+$'"
export const sessionCheck = `${accountCheck} AND stripe_checkout_session_id ~ '^cs_[A-Za-z0-9_]+$'`
export const windowCheck = "created_gte >= '1970-01-01T00:00:00Z'::timestamptz AND created_lt > created_gte AND date_trunc('second', created_gte) = created_gte AND date_trunc('second', created_lt) = created_lt"
export const progressCheck = "revision >= 0 AND ((page_status = 'ready') OR cursor IS NULL) AND (cursor IS NULL OR (direction = 'stripe_to_medusa' AND cursor ~ '^cs_[A-Za-z0-9_]{1,197}$') OR (direction = 'medusa_to_stripe' AND cursor ~ '^[A-Za-z0-9_:-]{1,200}$'))"
export const recheckCheck = "revision > 0 AND attempts >= 0 AND ((state = 'terminal') = (next_check_at IS NULL)) AND ((first_verified_observed_at IS NULL) = (first_verified_source IS NULL)) AND (first_verified_observed_at IS NULL OR first_verified_observed_at <= observed_at) AND ((verified_success_at IS NULL) = (success_event_id IS NULL)) AND (verified_success_at IS NULL OR (first_verified_observed_at IS NOT NULL AND verified_success_at <= observed_at AND success_event_id ~ '^evt_[A-Za-z0-9_]+$'))"
export const intentCheck = `attempts >= 0 AND request_fingerprint ~ '^[a-f0-9]{64}$' AND content_fingerprint ~ '^[a-f0-9]{64}$' AND idempotency_key ~ '^[A-Za-z0-9:_./-]{1,200}$' AND payment_case_id ~ '^paycase_[A-Za-z0-9_]{1,200}$' AND ((state = 'applied') = (applied_at IS NOT NULL)) AND ((state = 'applied') = (history_entry_id IS NOT NULL)) AND ((state = 'pending') = (next_attempt_at IS NOT NULL)) AND jsonb_typeof(transition_payload) = 'object' AND jsonb_typeof(transition_payload->'payment_case_id') = 'string' AND jsonb_typeof(transition_payload->'idempotency_key') = 'string' AND jsonb_typeof(transition_payload->'observed_at') = 'string' AND jsonb_typeof(transition_payload->'action') = 'string' AND jsonb_exists_all(transition_payload, array['payment_case_id','idempotency_key','observed_at','action']) AND transition_payload->>'payment_case_id' = payment_case_id AND transition_payload->>'idempotency_key' = idempotency_key AND transition_payload->>'observed_at' = to_char(observed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AND transition_payload->>'action' IN ('observe_payment','flag_for_review','confirm_without_order','order_found') AND (transition_payload - array['payment_case_id','idempotency_key','observed_at','action','note','source','payment_status','stripe_event_id','verified_success_at','stripe_payment_intent_id','stripe_charge_id','stripe_refund_id','reason','grace_elapsed','attribution_verified','order_absence_verified','order_id']) = '{}'::jsonb AND (NOT jsonb_exists(transition_payload, 'note') OR transition_payload->>'note' ~ '^[a-z][a-z0-9_]{0,79}$')`

export const ReconciliationCheckpoint = model.define("reconciliation_checkpoint", {
  id: model.id({ prefix: "reconcp" }).primaryKey(), ...account(), direction: model.enum(DIRECTIONS),
  created_gte: model.dateTime(), created_lt: model.dateTime(), cursor: model.text().nullable(),
  page_status: model.enum(["ready", "complete"]).default("ready"), revision: model.number().default(0),
  window_started_at: model.dateTime(), last_page_committed_at: model.dateTime().nullable(), completed_at: model.dateTime().nullable(),
  pages: model.hasMany(() => ReconciliationPage, { mappedBy: "checkpoint" }),
}).indexes([{ name: "IDX_recon_checkpoint_scope", on: ["stripe_account_id", "stripe_environment", "direction"], unique: true, where: null }]).checks([
  { name: "CHK_recon_checkpoint_scope", expression: accountCheck },
  { name: "CHK_recon_window", expression: windowCheck },
  { name: "CHK_recon_progress", expression: `${progressCheck} AND ((page_status = 'complete') = (completed_at IS NOT NULL))` },
  retained("CHK_recon_checkpoint_retained"),
])

// Receipts survive subsequent pages/windows, so a lost acknowledgement never
// mistakes an old identical request for permission to advance again.
export const ReconciliationPage = model.define("reconciliation_page", {
  id: model.id({ prefix: "reconpage" }).primaryKey(), checkpoint: model.belongsTo(() => ReconciliationCheckpoint, { mappedBy: "pages" }), page_key: model.text(),
  request_fingerprint: model.text(), committed_revision: model.number(), committed_at: model.dateTime(),
}).indexes([
  { name: "IDX_recon_page_key", on: ["checkpoint_id", "page_key"], unique: true, where: null },
  { name: "IDX_recon_page_revision", on: ["checkpoint_id", "committed_revision"], unique: true, where: null },
]).checks([
  { name: "CHK_recon_page_receipt", expression: "committed_revision > 0 AND request_fingerprint ~ '^[a-f0-9]{64}$' AND page_key ~ '^[A-Za-z0-9:_./-]{1,200}$'" }, retained("CHK_recon_page_retained"),
])

export const ReconciliationRecheck = model.define("reconciliation_recheck", {
  id: model.id({ prefix: "reconcheck" }).primaryKey(), ...session(), revision: model.number(),
  state: model.enum(RECHECK_STATES), reason: model.enum(REASONS), attempts: model.number(),
  observed_at: model.dateTime(), next_check_at: model.dateTime().nullable(),
  first_verified_observed_at: model.dateTime().nullable(), first_verified_source: model.enum(["stripe_api", "stripe_verified_event"]).nullable(),
  verified_success_at: model.dateTime().nullable(), success_event_id: model.text().nullable(),
  content_fingerprint: model.text(),
}).indexes([
  { name: "IDX_recon_recheck_scope", on: ["stripe_account_id", "stripe_environment", "stripe_checkout_session_id"], unique: true, where: null },
  { name: "IDX_recon_recheck_due", on: ["stripe_account_id", "stripe_environment", "next_check_at"], where: "state <> 'terminal'" },
]).checks([
  { name: "CHK_recon_recheck_scope", expression: sessionCheck },
  { name: "CHK_recon_recheck_state", expression: `${recheckCheck} AND content_fingerprint ~ '^[a-f0-9]{64}$'` }, retained("CHK_recon_recheck_retained"),
])

// No FK to payment_case: an intention may precede creation of its reserved
// stable dossier. No free-form creation data: the minimum is its Stripe scope.
export const ReconciliationIntent = model.define("reconciliation_intent", {
  id: model.id({ prefix: "reconintent" }).primaryKey(), ...session(), payment_case_id: model.text(),
  idempotency_key: model.text(), request_fingerprint: model.text(), content_fingerprint: model.text(),
  transition_payload: model.json(), observed_at: model.dateTime(), state: model.enum(["pending", "applied"]).default("pending"),
  attempts: model.number().default(0), next_attempt_at: model.dateTime().nullable(), last_reason: model.enum(REASONS).nullable(),
  applied_at: model.dateTime().nullable(), history_entry_id: model.text().nullable(),
}).indexes([
  { name: "IDX_recon_intent_key", on: ["idempotency_key"], unique: true, where: null },
  { name: "IDX_recon_intent_due", on: ["stripe_account_id", "stripe_environment", "next_attempt_at"], where: "state = 'pending'" },
  { name: "IDX_recon_intent_target", on: ["stripe_account_id", "stripe_environment", "stripe_checkout_session_id"], where: null },
  { name: "IDX_recon_intent_case", on: ["payment_case_id"], where: null },
]).checks([
  { name: "CHK_recon_intent_scope", expression: sessionCheck }, { name: "CHK_recon_intent_content", expression: intentCheck }, retained("CHK_recon_intent_retained"),
])
