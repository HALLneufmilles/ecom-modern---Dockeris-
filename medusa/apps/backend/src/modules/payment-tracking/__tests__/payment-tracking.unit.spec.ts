import { MedusaError } from "@medusajs/framework/utils"
import PaymentCase from "../models/payment-case"
import PaymentHistoryEntry from "../models/payment-history-entry"
import PaymentTrackingModuleService from "../service"
import { validateStripeScope } from "../schema"

// All Stripe/Medusa references below are fictitious. No network or DB in this file.
const scope = {
  stripe_account_id: "acct_fixture",
  stripe_environment: "test" as const,
  stripe_checkout_session_id: "cs_test_fixture",
}
const record = {
  id: "paycase_fixture", ...scope, case_status: "not_confirmed", payment_status: "unknown",
}
const base = Object.getPrototypeOf(PaymentTrackingModuleService.prototype)
const createService = () => Object.create(PaymentTrackingModuleService.prototype) as PaymentTrackingModuleService

afterEach(() => jest.restoreAllMocks())

describe("payment tracking model contract", () => {
  it("requires an explicit account/environment and retains uniqueness across closure/deletion", () => {
    expect(() => validateStripeScope(scope)).not.toThrow()
    for (const invalid of [
      { ...scope, stripe_account_id: "" },
      { ...scope, stripe_account_id: "platform" },
      { ...scope, stripe_environment: undefined },
      { ...scope, stripe_environment: "live" },
      { ...scope, stripe_checkout_session_id: "" },
    ]) {
      expect(() => validateStripeScope(invalid as typeof scope)).toThrow()
    }
    expect(PaymentCase.parse().indexes).toContainEqual(expect.objectContaining({
      name: "IDX_payment_case_stripe_scope_unique",
      on: ["stripe_account_id", "stripe_environment", "stripe_checkout_session_id"],
      unique: true,
      where: undefined,
    }))
    expect(PaymentCase.parse().cascades).toEqual({})
    expect(PaymentHistoryEntry.parse().cascades).toEqual({})
    expect(PaymentHistoryEntry.parse().indexes).toContainEqual(expect.objectContaining({
      name: "IDX_payment_history_idempotency", on: ["idempotency_key"], unique: true, where: undefined,
    }))
  })

  it("permits orphan references and stores distinct nullable verification dates", () => {
    for (const field of ["cart_id", "payment_collection_id", "payment_session_id", "order_id",
      "verified_success_at", "first_verified_observed_at", "last_inspected_at", "closed_at"] as const) {
      expect(PaymentCase.schema[field].parse()).toEqual(expect.objectContaining({ nullable: true }))
    }
    expect(PaymentCase.schema).not.toHaveProperty("stripe_checkout_created_at")
    expect(PaymentHistoryEntry.schema).not.toHaveProperty("stripe_payload")
    expect(PaymentHistoryEntry.schema).not.toHaveProperty("client_secret")
  })
})

describe("sequence 1A internal primitives (mocked persistence)", () => {
  it("creates only an unconfirmed case, allowlists fields and does not write history", async () => {
    jest.spyOn(base, "listPaymentCases").mockResolvedValue([])
    const create = jest.spyOn(base, "createPaymentCases").mockResolvedValue(record)
    const append = jest.spyOn(base, "createPaymentHistoryEntries")
    const result = await createService().createUnconfirmedCase({
      ...scope, payment_status: "succeeded", case_status: "confirmed_no_order", client_secret: "discarded",
    } as typeof scope)
    expect(result).toEqual({ record, created: true })
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      ...scope, payment_status: "unknown", case_status: "not_confirmed", cart_id: null, order_id: null,
    }))
    expect(create.mock.calls[0][0]).not.toHaveProperty("client_secret")
    expect(append).not.toHaveBeenCalled()
  })

  it("returns an existing case without merging references", async () => {
    jest.spyOn(base, "listPaymentCases").mockResolvedValue([record])
    const create = jest.spyOn(base, "createPaymentCases")
    expect(await createService().createUnconfirmedCase({ ...scope, cart_id: "cart_other" }))
      .toEqual({ record, created: false })
    expect(create).not.toHaveBeenCalled()
  })

  it("deduplicates a concurrent insert rejected by the installed Medusa unique-error mapper", async () => {
    jest.spyOn(base, "listPaymentCases").mockResolvedValueOnce([]).mockResolvedValueOnce([record])
    jest.spyOn(base, "createPaymentCases").mockRejectedValue(new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Payment case with stripe_account_id: acct_fixture, stripe_environment: test, stripe_checkout_session_id: cs_test_fixture, already exists."
    ))
    expect(await createService().createUnconfirmedCase(scope)).toEqual({ record, created: false })
  })

  it("propagates persistence failures instead of misreporting them as deduplication", async () => {
    jest.spyOn(base, "listPaymentCases").mockResolvedValue([])
    const failure = new Error("database unavailable")
    jest.spyOn(base, "createPaymentCases").mockRejectedValue(failure)
    await expect(createService().createUnconfirmedCase(scope)).rejects.toBe(failure)
  })

  it("disables the old unkeyed observation primitive, including spoofed human identities", async () => {
    const append = jest.spyOn(base, "createPaymentHistoryEntries")
    await expect(createService().appendObservation({
      payment_case_id: record.id, actor_type: "human", actor_id: "principal_fixture", note: "Inspection",
    })).rejects.toThrow("human writes require future authenticated Admin")
    await expect(createService().appendObservation({ actor_type: "system" })).rejects.toThrow("unavailable")
    expect(append).not.toHaveBeenCalled()
  })

  it.each([
    "createPaymentCases", "updatePaymentCases", "deletePaymentCases", "softDeletePaymentCases", "restorePaymentCases",
    "createPaymentHistoryEntries", "updatePaymentHistoryEntries", "deletePaymentHistoryEntries",
    "softDeletePaymentHistoryEntries", "restorePaymentHistoryEntries",
  ] as const)("blocks generated mutation %s", async (method) => {
    await expect(createService()[method]({ id: record.id })).rejects.toThrow("Direct payment tracking mutations are unavailable")
  })
})
