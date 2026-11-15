import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { PAYMENT_TRACKING_MODULE } from "../index"
import PaymentTrackingModuleService from "../service"
import { type SystemTransition } from "../transitions"

// Real PostgreSQL integration, no Stripe API/Customer/Order/payment calls.
// The runner creates/migrates/resets/drops ONLY this explicitly dedicated DB.
jest.setTimeout(60_000)
const databaseName = process.env.MVDW_PAYMENT_TRACKING_TEST_DB
if (!databaseName || !/^mvdw_pay_it_[a-z0-9_]{1,40}$/.test(databaseName)) {
  throw new Error("MVDW_PAYMENT_TRACKING_TEST_DB must name a disposable dedicated mvdw_pay_it_* database.")
}
const missing = ["DB_HOST", "DB_PORT", "DB_USERNAME", "DB_PASSWORD"].filter((key) => !process.env[key])
if (missing.length) throw new Error(`Missing PostgreSQL test environment: ${missing.join(", ")}.`)

const scope = {
  stripe_account_id: "acct_fixture",
  stripe_environment: "test" as const,
  stripe_checkout_session_id: "cs_test_fixture",
}

medusaIntegrationTestRunner({
  dbName: databaseName,
  cwd: process.cwd(),
  inApp: true,
  hooks: {
    beforeServerStart: async (container) => {
      // Same local non-SSL PostgreSQL convention as guest-order-access tests.
      const config = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE) as {
        projectConfig: { databaseDriverOptions?: Record<string, unknown> }
      }
      config.projectConfig.databaseDriverOptions = { ssl: false, sslmode: "disable" }
    },
  },
  testSuite: ({ dbConnection, getContainer }) => {
    const getService = () => getContainer().resolve<PaymentTrackingModuleService>(PAYMENT_TRACKING_MODULE)
    let sequence = 0
    const insertCase = async (overrides: Record<string, unknown> = {}) => {
      const data = {
        id: `paycase_sql_${++sequence}`,
        ...scope,
        stripe_checkout_session_id: `cs_test_sql_${sequence}`,
        ...overrides,
      }
      const columns = Object.keys(data)
      const result = await dbConnection.raw(
        `INSERT INTO payment_case (${columns.map((key) => `"${key}"`).join(", ")})
         VALUES (${columns.map(() => "?").join(", ")}) RETURNING *`,
        Object.values(data)
      )
      return result.rows[0]
    }
    const insertHistory = async (caseId: string, overrides: Record<string, unknown> = {}) => {
      const data = {
        id: `payhist_sql_${++sequence}`, payment_case_id: caseId,
        idempotency_key: `sql:${sequence}`, request_fingerprint: "a".repeat(64),
        transition_action: "observe_payment", observation_source: "stripe_api",
        kind: "system_observation", actor_type: "system", occurred_at: new Date(),
        previous_case_status: "not_confirmed", new_case_status: "not_confirmed",
        previous_payment_status: "unknown", new_payment_status: "unknown",
        ...overrides,
      }
      const columns = Object.keys(data)
      return dbConnection.raw(
        `INSERT INTO payment_history_entry (${columns.map((key) => `"${key}"`).join(", ")})
         VALUES (${columns.map(() => "?").join(", ")})`, Object.values(data)
      )
    }

    describe("payment tracking additive migration and PostgreSQL constraints", () => {
      it("persists orphan references and independent verification timestamps", async () => {
        const orphan = await insertCase()
        expect(orphan).toEqual(expect.objectContaining({
          cart_id: null, payment_collection_id: null, payment_session_id: null, order_id: null,
          amount_minor: null, currency_code: null, verified_success_at: null,
          first_verified_observed_at: null, last_inspected_at: null, closed_at: null,
          payment_status: "unknown", case_status: "not_confirmed",
        }))
        const successAt = new Date("2026-11-01T09:00:00Z")
        const observedAt = new Date("2026-11-02T12:00:00Z")
        const verified = await insertCase({
          cart_id: "cart_fixture", payment_collection_id: "paycol_fixture", payment_session_id: "payses_fixture",
          amount_minor: 12345, currency_code: "eur", stripe_payment_intent_id: "pi_fixture",
          stripe_charge_id: "ch_fixture", payment_status: "succeeded", case_status: "confirmed_no_order",
          verified_success_at: successAt, first_verified_observed_at: observedAt, last_inspected_at: observedAt,
        })
        expect(verified.verified_success_at).toEqual(successAt)
        expect(verified.first_verified_observed_at).toEqual(observedAt)
        const fallback = await insertCase({
          payment_status: "succeeded", case_status: "confirmed_no_order", first_verified_observed_at: observedAt,
        })
        expect(fallback.verified_success_at).toBeNull()
        expect(fallback.first_verified_observed_at).toEqual(observedAt)
      })

      it("enforces scoped uniqueness in SQL including closed cases, and explicitly deduplicates concurrent creation", async () => {
        const service = getService()
        const attempts = await Promise.all(Array.from({ length: 3 }, () => service.createUnconfirmedCase(scope)))
        expect(attempts.filter((result) => result.created)).toHaveLength(1)
        expect(new Set(attempts.map((result) => result.record.id)).size).toBe(1)
        await expect(insertCase(scope)).rejects.toMatchObject({ code: "23505" })
        const production = await service.createUnconfirmedCase({ ...scope, stripe_environment: "production" })
        const otherAccount = await service.createUnconfirmedCase({ ...scope, stripe_account_id: "acct_otherfixture" })
        expect(production.created).toBe(true)
        expect(otherAccount.created).toBe(true)
        await insertCase({
          ...scope, stripe_checkout_session_id: "cs_test_closed", case_status: "resolved_no_action", closed_at: new Date(),
        })
        await expect(insertCase({ ...scope, stripe_checkout_session_id: "cs_test_closed" }))
          .rejects.toMatchObject({ code: "23505" })
        const { rows } = await dbConnection.raw(
          `SELECT indexdef FROM pg_indexes WHERE tablename = 'payment_case'
           AND indexname = 'IDX_payment_case_stripe_scope_unique'`
        )
        expect(rows).toHaveLength(1)
        expect(rows[0].indexdef).not.toMatch(/WHERE/i)
      })

      it("rejects invalid scope, amount, status, verification, closure and retention fields in SQL", async () => {
        const invalidCases = [
          { stripe_account_id: null }, { stripe_account_id: "platform" }, { stripe_environment: null },
          { stripe_environment: "live" }, { stripe_checkout_session_id: "" }, { payment_status: "paid" },
          { case_status: "unknown" }, { amount_minor: -1, currency_code: "eur" },
          { amount_minor: 100 }, { currency_code: "EUR" },
          { payment_status: "succeeded" },
          { verified_success_at: new Date() }, { case_status: "confirmed_no_order" },
          { case_status: "resolved_no_action" }, { closed_at: new Date() },
          { case_status: "resolved_order_found", closed_at: new Date() },
          { case_status: "resolved_refunded", closed_at: new Date() }, { deleted_at: new Date() },
        ]
        for (const invalid of invalidCases) {
          await expect(insertCase(invalid)).rejects.toMatchObject({ code: expect.stringMatching(/^(23502|23514)$/) })
        }
      })

      it("never records unpaid/expired/pending/no_payment_required as verified receipt of funds", async () => {
        for (const paymentStatus of ["unpaid", "expired", "pending", "no_payment_required"]) {
          const unconfirmed = await insertCase({ payment_status: paymentStatus })
          expect(unconfirmed.first_verified_observed_at).toBeNull()
          await expect(insertCase({ payment_status: paymentStatus, first_verified_observed_at: new Date() }))
            .rejects.toMatchObject({ code: "23514" })
          await expect(insertCase({ payment_status: paymentStatus, case_status: "confirmed_no_order" }))
            .rejects.toMatchObject({ code: "23514" })
        }
      })

      it("stores uncertain attribution, investigation and valid resolutions without exposing automatic refund/no-action resolution", async () => {
        for (const caseStatus of ["attribution_uncertain", "investigating"]) {
          expect((await insertCase({ case_status: caseStatus })).case_status).toBe(caseStatus)
        }
        const found = await insertCase({
          case_status: "resolved_order_found", order_id: "order_fixture", closed_at: new Date(),
        })
        expect(found.order_id).toBe("order_fixture")
        const refunded = await insertCase({
          case_status: "resolved_refunded", payment_status: "refunded", stripe_refund_id: "re_fixture",
          first_verified_observed_at: new Date(), closed_at: new Date(),
        })
        expect(refunded.stripe_refund_id).toBe("re_fixture")
        await expect(insertCase({
          case_status: "confirmed_no_order", payment_status: "succeeded", order_id: "order_fixture",
          first_verified_observed_at: new Date(),
        })).rejects.toMatchObject({ code: "23514" })
      })

      it("persists allowlisted observations, rejects incomplete human entries and protects the parent FK", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        await service.applySystemTransition({
          payment_case_id: record.id, idempotency_key: "observation:fixture", observed_at: new Date(),
          action: "observe_payment", source: "stripe_api", payment_status: "pending",
        })
        await expect(service.appendObservation({
          payment_case_id: record.id, occurred_at: new Date(), actor_type: "human",
          actor_id: "principal_fixture", note: "Inspection requested.",
        })).rejects.toThrow("human writes require future authenticated Admin")
        const entries = await service.listPaymentHistoryEntries({ payment_case_id: record.id })
        expect(entries).toHaveLength(1)
        expect(entries[0]).toEqual(expect.objectContaining({
          actor_type: "system", actor_id: null, previous_case_status: "not_confirmed", new_case_status: "not_confirmed",
        }))
        for (const invalid of [
          { actor_type: "human", kind: "human_intervention" },
          { actor_type: "human", kind: "human_intervention", actor_id: "principal_fixture", note: " " },
          { actor_type: "human", kind: "human_intervention", actor_id: " ", note: "Inspection" },
          { actor_type: "system", actor_id: "principal_fixture" },
          { kind: "human_intervention" }, { kind: "unknown" }, { new_case_status: "unknown" },
          { new_payment_status: "paid" }, { previous_case_status: null }, { deleted_at: new Date() },
          { idempotency_key: " " }, { request_fingerprint: "not-a-sha256" },
          { observation_source: "client" }, { transition_action: "resolve_refunded" },
        ]) {
          await expect(insertHistory(record.id, invalid)).rejects.toMatchObject({ code: "23514" })
        }
        for (const field of ["idempotency_key", "request_fingerprint", "observation_source", "transition_action"]) {
          await expect(insertHistory(record.id, { [field]: null })).rejects.toMatchObject({ code: "23502" })
        }
        await expect(insertHistory("paycase_missing")).rejects.toMatchObject({ code: "23503" })
        await expect(dbConnection.raw("DELETE FROM payment_case WHERE id = ?", [record.id]))
          .rejects.toMatchObject({ code: "23503" })
      })

      it("blocks generated history mutations and case deletion through the module service", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        const { entry } = await service.applySystemTransition({ payment_case_id: record.id, idempotency_key: "observation:append-only", observed_at: new Date(), action: "observe_payment", source: "stripe_api", payment_status: "pending" })
        for (const method of ["updatePaymentHistoryEntries", "deletePaymentHistoryEntries",
          "softDeletePaymentHistoryEntries", "restorePaymentHistoryEntries"] as const) {
          await expect(service[method]({ id: entry.id })).rejects.toThrow("Direct payment tracking mutations are unavailable")
        }
        await expect(service.deletePaymentCases(record.id)).rejects.toThrow("Direct payment tracking mutations are unavailable")
        expect(await service.listPaymentHistoryEntries({ payment_case_id: record.id })).toHaveLength(1)
      })

      const observedAt = new Date("2026-11-02T12:00:00Z")
      const observation = (id: string, overrides: Record<string, unknown> = {}): SystemTransition => ({
        payment_case_id: id, idempotency_key: "observation:verified", observed_at: observedAt,
        action: "observe_payment", source: "stripe_api", payment_status: "succeeded", ...overrides,
      } as SystemTransition)
      const caseRow = async (id: string) => (await dbConnection.raw("SELECT * FROM payment_case WHERE id = ?", [id])).rows[0]
      const historyRows = async (id: string) => (await dbConnection.raw("SELECT * FROM payment_history_entry WHERE payment_case_id = ? ORDER BY id", [id])).rows

      it("commits dossier and journal together, retaining distinct success/observation dates and append-only history", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        const first = await service.applySystemTransition(observation(record.id))
        expect(first.replayed).toBe(false)
        expect(first.entry).toMatchObject({
          previous_payment_status: "unknown", new_payment_status: "succeeded",
          previous_case_status: "not_confirmed", new_case_status: "not_confirmed",
          observation_source: "stripe_api", actor_type: "system", actor_id: null,
        })
        expect(await caseRow(record.id)).toMatchObject({ first_verified_observed_at: observedAt, verified_success_at: null })
        const originalJournal = JSON.stringify(await historyRows(record.id))
        const successAt = new Date("2026-11-01T09:00:00Z")
        await service.applySystemTransition(observation(record.id, {
          idempotency_key: "stripe-event:acct_fixture:test:evt_success", source: "stripe_verified_event",
          stripe_event_id: "evt_success", verified_success_at: successAt, observed_at: new Date("2026-11-02T12:01:00Z"),
        }))
        await service.applySystemTransition({
          payment_case_id: record.id, idempotency_key: "assessment:grace", observed_at: new Date("2026-11-02T12:30:00Z"),
          action: "confirm_without_order", grace_elapsed: true, attribution_verified: true, order_absence_verified: true,
        })
        expect(await caseRow(record.id)).toMatchObject({
          payment_status: "succeeded", case_status: "confirmed_no_order", verified_success_at: successAt,
          first_verified_observed_at: observedAt, closed_at: null,
        })
        await service.applySystemTransition({
          payment_case_id: record.id, idempotency_key: "order:found", observed_at: new Date("2026-11-02T13:00:00Z"),
          action: "order_found", order_id: "order_fixture", attribution_verified: true,
        })
        expect(await caseRow(record.id)).toMatchObject({
          case_status: "resolved_order_found", order_id: "order_fixture", closed_at: new Date("2026-11-02T13:00:00Z"),
        })
        const journal = await historyRows(record.id)
        expect(journal).toHaveLength(4)
        expect(JSON.stringify(journal.filter((entry: { id: string }) => entry.id === first.entry.id))).toBe(originalJournal)
        // A replay after subsequent transitions returns the same historic entry.
        expect(await service.applySystemTransition(observation(record.id))).toEqual({ entry: first.entry, replayed: true })
        expect(await historyRows(record.id)).toHaveLength(4)
        for (const method of ["createPaymentHistoryEntries", "updatePaymentHistoryEntries", "deletePaymentHistoryEntries", "softDeletePaymentHistoryEntries", "restorePaymentHistoryEntries"] as const) {
          await expect(service[method]({ id: first.entry.id })).rejects.toThrow("unavailable")
        }
      })

      it("rolls back the dossier when the journal insert fails, then permits retry with the same key", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        const before = await caseRow(record.id)
        // Real SQL failure injection, ONLY in the dedicated disposable test DB.
        await dbConnection.raw("ALTER TABLE payment_history_entry ADD CONSTRAINT test_reject_history CHECK (note IS DISTINCT FROM 'reject_fixture')")
        try {
          await expect(service.applySystemTransition(observation(record.id, { note: "reject_fixture" }))).rejects.toMatchObject({ code: "23514" })
          expect(await caseRow(record.id)).toEqual(before)
          expect(await historyRows(record.id)).toHaveLength(0)
        } finally {
          await dbConnection.raw("ALTER TABLE payment_history_entry DROP CONSTRAINT test_reject_history")
        }
        expect((await service.applySystemTransition(observation(record.id, { note: "reject_fixture" }))).replayed).toBe(false)
        expect(await historyRows(record.id)).toHaveLength(1)
      })

      it("does not append history when the dossier update fails", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        const before = await caseRow(record.id)
        await dbConnection.raw("ALTER TABLE payment_case ADD CONSTRAINT test_reject_case CHECK (payment_status <> 'succeeded')")
        try {
          await expect(service.applySystemTransition(observation(record.id))).rejects.toMatchObject({ code: "23514" })
          expect(await caseRow(record.id)).toEqual(before)
          expect(await historyRows(record.id)).toHaveLength(0)
        } finally {
          await dbConnection.raw("ALTER TABLE payment_case DROP CONSTRAINT test_reject_case")
        }
      })

      it("serializes concurrent same-key delivery and enforces SQL uniqueness independently of the service", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        const results = await Promise.all(Array.from({ length: 5 }, () => service.applySystemTransition(observation(record.id))))
        expect(results.filter((result) => !result.replayed)).toHaveLength(1)
        expect(new Set(results.map((result) => result.entry.id)).size).toBe(1)
        expect(await historyRows(record.id)).toHaveLength(1)
        await expect(insertHistory(record.id, { idempotency_key: "observation:verified" })).rejects.toMatchObject({ code: "23505" })
        const anotherCase = await insertCase()
        await expect(insertHistory(anotherCase.id, { idempotency_key: "observation:verified" })).rejects.toMatchObject({ code: "23505" })
        const { rows } = await dbConnection.raw("SELECT indexdef FROM pg_indexes WHERE indexname = 'IDX_payment_history_idempotency'")
        expect(rows).toHaveLength(1)
        expect(rows[0].indexdef).not.toMatch(/WHERE/i)
      })

      it("serializes distinct keys without losing independently observed references or journal continuity", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        await Promise.all([
          service.applySystemTransition(observation(record.id, { idempotency_key: "observation:intent", stripe_payment_intent_id: "pi_fixture" })),
          service.applySystemTransition(observation(record.id, { idempotency_key: "observation:charge", stripe_charge_id: "ch_fixture" })),
        ])
        expect(await caseRow(record.id)).toMatchObject({ stripe_payment_intent_id: "pi_fixture", stripe_charge_id: "ch_fixture" })
        const entries = await historyRows(record.id)
        expect(entries).toHaveLength(2)
        expect(entries.filter((entry: { previous_payment_status: string }) => entry.previous_payment_status === "unknown")).toHaveLength(1)
        expect(entries.filter((entry: { previous_payment_status: string }) => entry.previous_payment_status === "succeeded")).toHaveLength(1)
      })

      it("rejects contradictory key reuse, including concurrent delivery, without partial writes", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        const attempts = await Promise.allSettled([
          service.applySystemTransition(observation(record.id, { note: "first content" })),
          service.applySystemTransition(observation(record.id, { note: "contradictory content" })),
        ])
        expect(attempts.filter((result) => result.status === "fulfilled")).toHaveLength(1)
        expect(attempts.find((result) => result.status === "rejected")).toMatchObject({
          status: "rejected", reason: { code: "IDEMPOTENCY_CONFLICT" },
        })
        const journalBefore = await historyRows(record.id)
        const caseBefore = await caseRow(record.id)
        await expect(service.applySystemTransition(observation(record.id, { payment_status: "pending" })))
          .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" })
        expect(await caseRow(record.id)).toEqual(caseBefore)
        expect(await historyRows(record.id)).toEqual(journalBefore)
        const anotherCase = await insertCase()
        await expect(service.applySystemTransition(observation(anotherCase.id)))
          .rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" })
        expect(await historyRows(anotherCase.id)).toHaveLength(0)
        expect((await caseRow(anotherCase.id)).payment_status).toBe("unknown")
      })

      it("rejects forbidden/stale transitions and unauthenticated writes with no changes", async () => {
        const service = getService()
        const { record } = await service.createUnconfirmedCase(scope)
        for (const payment_status of ["unpaid", "expired", "pending", "no_payment_required"] as const) {
          await service.applySystemTransition(observation(record.id, { payment_status, idempotency_key: `observation:${payment_status}` }))
          const before = await caseRow(record.id)
          const journalBefore = await historyRows(record.id)
          await expect(service.applySystemTransition({
            payment_case_id: record.id, idempotency_key: `assessment:${payment_status}`, observed_at: observedAt,
            action: "confirm_without_order", grace_elapsed: true, attribution_verified: true, order_absence_verified: true,
          })).rejects.toMatchObject({ code: "INVALID_TRANSITION" })
          expect(await caseRow(record.id)).toEqual(before)
          expect(await historyRows(record.id)).toEqual(journalBefore)
        }
        const before = await caseRow(record.id)
        const journalBefore = await historyRows(record.id)
        await expect(service.applySystemTransition(observation(record.id, { observed_at: new Date("2026-11-01") })))
          .rejects.toMatchObject({ code: "STALE_OBSERVATION" })
        await expect(service.applySystemTransition(observation(record.id, { actor_id: "admin_spoofed", actor_type: "human", note: "Human note" })))
          .rejects.toMatchObject({ code: "INVALID_TRANSITION" })
        await expect(service.applySystemTransition(observation(record.id, { case_status: "resolved_refunded" })))
          .rejects.toMatchObject({ code: "INVALID_TRANSITION" })
        await expect(service.applySystemTransition(observation(record.id, {
          source: "stripe_verified_event", stripe_event_id: "evt_wrongscope", idempotency_key: "stripe-event:acct_other:test:evt_wrongscope",
        }))).rejects.toMatchObject({ code: "INVALID_TRANSITION" })
        expect(await caseRow(record.id)).toEqual(before)
        expect(await historyRows(record.id)).toEqual(journalBefore)
      })
    })
  },
})
