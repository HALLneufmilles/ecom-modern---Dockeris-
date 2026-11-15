import { ContainerRegistrationKeys, generateEntityId, MedusaError, MedusaService } from "@medusajs/framework/utils"
import PaymentCase from "./models/payment-case"
import PaymentHistoryEntry from "./models/payment-history-entry"
import { type StripeScope, validateStripeScope } from "./schema"
import { type CaseState, type SystemTransition, normalizeTransition, planTransition, transitionFingerprint, PaymentTransitionError } from "./transitions"

type CreateUnconfirmedCase = StripeScope & {
  cart_id?: string | null
  payment_collection_id?: string | null
  payment_session_id?: string | null
  order_id?: string | null
  amount_minor?: number | null
  currency_code?: string | null
  stripe_payment_intent_id?: string | null
  stripe_charge_id?: string | null
  stripe_refund_id?: string | null
}

const disabled = (): never => {
  throw new Error("Direct payment tracking mutations are unavailable. Use the explicit system transition primitive; human writes require future authenticated Admin orchestration.")
}

// Same injected Knex connection/transaction convention as guest-order-access.
type Query = {
  where: (filters: Record<string, unknown>) => Query
  whereNull: (column: string) => Query
  forUpdate: () => Query
  first: () => Promise<unknown>
  update: (data: Record<string, unknown>) => Promise<number>
  insert: (data: Record<string, unknown>) => { returning: (columns: string) => Promise<HistoryRecord[]> }
}
type Transaction = { (table: string): Query; raw: (sql: string, bindings: unknown[]) => Promise<unknown> }
type Connection = { transaction: <T>(callback: (transaction: Transaction) => Promise<T>) => Promise<T> }
type HistoryRecord = { id: string; request_fingerprint: string; [key: string]: unknown }

const isScopeConflict = (error: unknown): boolean => {
  const candidate = error as { code?: string; constraint?: string; type?: string; message?: string }
  return (candidate?.code === "23505" && candidate.constraint === "IDX_payment_case_stripe_scope_unique")
    // The installed Medusa DB mapper replaces PostgreSQL unique errors with INVALID_DATA.
    || (candidate?.type === MedusaError.Types.INVALID_DATA
      && Boolean(candidate.message?.startsWith("Payment case with stripe_account_id: "))
      && Boolean(candidate.message?.includes("stripe_environment: "))
      && Boolean(candidate.message?.includes("stripe_checkout_session_id: "))
      && Boolean(candidate.message?.endsWith(", already exists.")))
}

class PaymentTrackingModuleService extends MedusaService({ PaymentCase, PaymentHistoryEntry }) {
  private readonly connection: Connection

  constructor(container: Record<string, unknown>) {
    super(container)
    this.connection = container[ContainerRegistrationKeys.PG_CONNECTION] as Connection
  }

  async findCaseByStripeSession(scope: StripeScope) {
    validateStripeScope(scope)
    const records = await this.listPaymentCases({
      stripe_account_id: scope.stripe_account_id,
      stripe_environment: scope.stripe_environment,
      stripe_checkout_session_id: scope.stripe_checkout_session_id,
    }, { take: 1 })
    return records[0] ?? null
  }

  // Creates only an unconfirmed dossier. Does not append a journal entry and
  // does not claim to implement atomic dossier + history creation/transitions.
  async createUnconfirmedCase(input: CreateUnconfirmedCase) {
    validateStripeScope(input)
    const existing = await this.findCaseByStripeSession(input)
    if (existing) return { record: existing, created: false }

    try {
      const record = await super.createPaymentCases({
        stripe_account_id: input.stripe_account_id,
        stripe_environment: input.stripe_environment,
        stripe_checkout_session_id: input.stripe_checkout_session_id,
        cart_id: input.cart_id ?? null,
        payment_collection_id: input.payment_collection_id ?? null,
        payment_session_id: input.payment_session_id ?? null,
        order_id: input.order_id ?? null,
        amount_minor: input.amount_minor ?? null,
        currency_code: input.currency_code ?? null,
        stripe_payment_intent_id: input.stripe_payment_intent_id ?? null,
        stripe_charge_id: input.stripe_charge_id ?? null,
        stripe_refund_id: input.stripe_refund_id ?? null,
        payment_status: "unknown",
        case_status: "not_confirmed",
      })
      return { record, created: true }
    } catch (error) {
      if (!isScopeConflict(error)) throw error
      const winner = await this.findCaseByStripeSession(input)
      if (!winner) throw error
      // Deduplication never overwrites or merges existing references/statuses.
      return { record: winner, created: false }
    }
  }

  // Not an HTTP/authentication boundary. Only trusted backend callers may attest
  // verified evidence. No arbitrary patch, actor_id, human resolution or refund.
  // Returns the original immutable journal result on replay, not today's case.
  async applySystemTransition(raw: SystemTransition): Promise<{ entry: HistoryRecord; replayed: boolean }> {
    const input = normalizeTransition(raw)
    const fingerprint = transitionFingerprint(input)
    return this.connection.transaction(async (transaction) => {
      // Key lock first: a key reused for a different dossier is a conflict too.
      await transaction.raw("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [`payment-tracking-key:${input.idempotency_key}`])
      const previous = await transaction("payment_history_entry").where({ idempotency_key: input.idempotency_key })
        .first() as HistoryRecord | undefined
      if (previous) {
        if (previous.request_fingerprint !== fingerprint) {
          throw new PaymentTransitionError("IDEMPOTENCY_CONFLICT", "Idempotency key already committed with different content.")
        }
        return { entry: previous, replayed: true }
      }
      await transaction.raw("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [`payment-tracking:${input.payment_case_id}`])
      const current = await transaction("payment_case").where({ id: input.payment_case_id })
        .whereNull("deleted_at").forUpdate().first() as (CaseState & StripeScope) | undefined
      if (!current) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Payment case not found.")
      if (input.action === "observe_payment" && input.source === "stripe_verified_event"
        && input.idempotency_key !== `stripe-event:${current.stripe_account_id}:${current.stripe_environment}:${input.stripe_event_id}`) {
        throw new PaymentTransitionError("INVALID_TRANSITION", "Stripe event key does not match the dossier account/environment.")
      }
      // Replay lookup deliberately precedes current-state/time preconditions.
      const planned = planTransition(current, input)
      // Never spread the database row into an update (relations/internal fields).
      const patch = Object.fromEntries([
        "payment_status", "case_status", "order_id", "verified_success_at", "first_verified_observed_at",
        "last_inspected_at", "closed_at", "stripe_payment_intent_id", "stripe_charge_id", "stripe_refund_id",
      ].map((key) => [key, planned[key as keyof CaseState]]))
      const count = await transaction("payment_case").where({ id: current.id }).whereNull("deleted_at")
        .update({ ...patch, updated_at: new Date() })
      if (count !== 1) throw new Error("Payment case update did not affect exactly one row.")
      const [entry] = await transaction("payment_history_entry").insert({
        id: generateEntityId(undefined, "payhist"), payment_case_id: current.id,
        idempotency_key: input.idempotency_key, request_fingerprint: fingerprint,
        transition_action: input.action,
        observation_source: input.action === "observe_payment" ? input.source
          : input.action === "order_found" ? "medusa_order" : "system_assessment",
        kind: planned.case_status !== current.case_status || planned.payment_status !== current.payment_status
          ? "transition" : "system_observation",
        occurred_at: input.observed_at, actor_type: "system", actor_id: null, note: input.note ?? null,
        previous_case_status: current.case_status, new_case_status: planned.case_status,
        previous_payment_status: current.payment_status, new_payment_status: planned.payment_status,
        stripe_event_id: input.action === "observe_payment" ? input.stripe_event_id ?? null : null,
        stripe_payment_intent_id: planned.stripe_payment_intent_id,
        stripe_charge_id: planned.stripe_charge_id, stripe_refund_id: planned.stripe_refund_id,
      }).returning("*")
      if (!entry) throw new Error("Payment history insert returned no entry.")
      return { entry, replayed: false }
    })
  }

  // Sequence 1A primitive retired: it allowed spoofable human identity and
  // unkeyed journal writes. No public/internal caller can use it as a bypass.
  async appendObservation(..._args: unknown[]): Promise<never> { return disabled() }

  // Override every generated write method: no bypass of the limited primitives,
  // no history update/delete/soft-delete/restore and no case purge or transition.
  async createPaymentCases(..._args: unknown[]): Promise<never> { return disabled() }
  async updatePaymentCases(..._args: unknown[]): Promise<never> { return disabled() }
  async deletePaymentCases(..._args: unknown[]): Promise<never> { return disabled() }
  async softDeletePaymentCases(..._args: unknown[]): Promise<never> { return disabled() }
  async restorePaymentCases(..._args: unknown[]): Promise<never> { return disabled() }
  async createPaymentHistoryEntries(..._args: unknown[]): Promise<never> { return disabled() }
  async updatePaymentHistoryEntries(..._args: unknown[]): Promise<never> { return disabled() }
  async deletePaymentHistoryEntries(..._args: unknown[]): Promise<never> { return disabled() }
  async softDeletePaymentHistoryEntries(..._args: unknown[]): Promise<never> { return disabled() }
  async restorePaymentHistoryEntries(..._args: unknown[]): Promise<never> { return disabled() }
}

export default PaymentTrackingModuleService
