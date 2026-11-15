import StripeCheckoutProviderService from "../modules/stripe-checkout/service"
import { currentRefundOperation } from "../modules/stripe-reconciliation/refund-recovery"
import { BigNumber } from "@medusajs/framework/utils"

jest.mock("../modules/stripe-reconciliation/refund-recovery", () => ({ currentRefundOperation: jest.fn() }))

const medusaMetadata = {
  medusa_cart_id: "cart_test",
  medusa_payment_collection_id: "paycol_test",
  medusa_payment_session_id: "payses_test",
  medusa_expected_total: "1800",
}

const input = {
  amount: 18,
  currency_code: "eur",
  context: { idempotency_key: "checkout_test" },
  data: {
    session_id: "payses_test",
    cart_id: "cart_test",
    payment_collection_id: "paycol_test",
    success_url: "https://example.com/success",
    cancel_url: "https://example.com/cancel",
    customer_email: "customer@example.com",
    line_items: [{ name: "Item", description: "Description", image: "https://example.com/item.png", quantity: 2, unit_amount: 10 }],
    discount_amount: 2,
    expected_total: 18,
    currency_code: "eur",
  },
} as any

describe("Stripe Checkout provider creation metadata", () => {
  let warning: jest.SpyInstance

  beforeEach(() => { warning = jest.spyOn(console, "warn").mockImplementation(() => {}) })
  afterEach(() => { warning.mockRestore(); jest.mocked(currentRefundOperation).mockReset() })

  const setup = (environment?: string) => {
    const provider = new StripeCheckoutProviderService({}, {
      apiKey: "sk_test_not_a_real_key",
      environment,
    })
    const createSession = jest.fn().mockResolvedValue({
      id: "cs_test", url: "https://example.com/checkout", status: "open",
      payment_status: "unpaid", amount_total: 1800, currency: "eur",
    })
    const createCoupon = jest.fn().mockResolvedValue({ id: "coupon_test" })
    ;(provider as any).stripe_ = {
      checkout: { sessions: { create: createSession } },
      coupons: { create: createCoupon },
    }
    return { provider, createSession, createCoupon }
  }

  test("propagates refund failure and preserves the idempotency key on explicit retry", async () => {
    const { provider } = setup("test")
    const refund = jest.fn().mockRejectedValueOnce(new Error("simulated refund failure"))
      .mockResolvedValueOnce({ id: "re_test" })
    ;(provider as any).stripe_ = {
      checkout: { sessions: { retrieve: jest.fn().mockResolvedValue({
        id: "cs_test", status: "complete", payment_status: "paid", payment_intent: "pi_test", currency: "eur",
      }) } }, refunds: { create: refund },
    }
    const request = { amount: 18, data: { id: "cs_test" }, context: { idempotency_key: "refund_test" } } as any
    await expect(provider.refundPayment(request)).rejects.toThrow("simulated refund failure")
    expect(refund).toHaveBeenCalledTimes(1)
    await expect(provider.refundPayment(request)).resolves.toMatchObject({ data: { payment_intent: "pi_test" } })
    expect(refund).toHaveBeenCalledTimes(2)
    expect(refund.mock.calls[0]).toEqual(refund.mock.calls[1])
    expect(refund.mock.calls[0]).toEqual([{ payment_intent: "pi_test", amount: 1800 }, { idempotencyKey: "refund_test" }])
  })

  test("accepts native Medusa raw refund amounts and rejects invalid financial values before Stripe", async () => {
    const { provider } = setup("test")
    const create = jest.fn().mockResolvedValue({ id: "re_fixture" })
    ;(provider as any).stripe_ = {
      checkout: { sessions: { retrieve: async () => ({ currency: "eur", payment_intent: "pi_fixture" }) } },
      refunds: { create },
    }
    const nativeAmount = new BigNumber(100).raw
    expect(Number(nativeAmount)).toBeNaN()
    await provider.refundPayment({ amount: nativeAmount, data: { id: "cs_fixture" } } as any)
    expect(create).toHaveBeenLastCalledWith({ payment_intent: "pi_fixture", amount: 10000 }, undefined)
    for (const amount of [new BigNumber(-1).raw, { value: "NaN", precision: 20 },
      { value: "Infinity", precision: 20 }, new BigNumber(Number.MAX_SAFE_INTEGER).raw]) {
      await expect(provider.refundPayment({ amount, data: { id: "cs_fixture" } } as any)).rejects.toThrow("Invalid Stripe Checkout amount")
    }
    expect(create).toHaveBeenCalledTimes(1)
  })

  test("records the Stripe refund and re-reads it on recovery before confirming Medusa", async () => {
    const { provider } = setup("test")
    const receipt = { id: "re_fixture", payment_intent: "pi_fixture", amount: 1800, currency: "eur" }
    const create = jest.fn().mockResolvedValue({ ...receipt, status: "pending" })
    const retrieve = jest.fn().mockResolvedValue({ ...receipt, status: "succeeded" })
    ;(provider as any).stripe_ = {
      checkout: { sessions: { retrieve: async () => ({ currency: "eur", payment_intent: "pi_fixture" }) } },
      refunds: { create, retrieve },
    }
    const context = {
      key: "a2_fixture", startStripeRefund: jest.fn().mockResolvedValueOnce(null).mockResolvedValue("re_fixture"),
      recordStripeRefund: jest.fn(), confirm: jest.fn(),
    }
    jest.mocked(currentRefundOperation).mockReturnValue(context)
    const request = { amount: 18, data: { id: "cs_fixture" }, context: { idempotency_key: "ref_local" } } as any
    await expect(provider.refundPayment(request)).rejects.toThrow("requires reconciliation")
    expect(context.recordStripeRefund).toHaveBeenCalledWith("re_fixture", "pending")
    expect(context.confirm).not.toHaveBeenCalled()
    await provider.refundPayment(request)
    expect(retrieve).toHaveBeenCalledWith("re_fixture")
    expect(create).toHaveBeenCalledTimes(1)
    expect(context.recordStripeRefund).toHaveBeenCalledWith("re_fixture", "succeeded")
    expect(context.confirm).toHaveBeenCalledWith("ref_local")
    retrieve.mockResolvedValue({ ...receipt, amount: 1700, status: "succeeded" })
    await expect(provider.refundPayment(request)).rejects.toThrow("Inconsistent Stripe refund evidence")
    expect(context.confirm).toHaveBeenCalledTimes(1)
  })

  test("canceling an already paid Checkout Session does not request a refund", async () => {
    const { provider } = setup("test")
    const expire = jest.fn(), refund = jest.fn()
    ;(provider as any).stripe_ = {
      checkout: { sessions: {
        retrieve: jest.fn().mockResolvedValue({ id: "cs_test", status: "complete", payment_status: "paid" }), expire,
      } }, refunds: { create: refund },
    }
    await provider.cancelPayment({ data: { id: "cs_test" } } as any)
    expect(expire).not.toHaveBeenCalled()
    expect(refund).not.toHaveBeenCalled()
  })

  test.each(["test", "production"])("adds matching markers in %s mode and preserves creation parameters", async (environment) => {
    const { provider, createSession, createCoupon } = setup(environment)
    const metadata = { ...medusaMetadata, mvdw_project: "MVDW", mvdw_stripe_environment: environment }

    const result = await provider.initiatePayment(input)

    expect(warning).not.toHaveBeenCalled()
    expect(createCoupon).toHaveBeenCalledWith({
      duration: "once", amount_off: 200, currency: "eur", name: "Medusa discount", metadata,
    }, { idempotencyKey: "checkout_test:discount" })
    expect(createSession).toHaveBeenCalledWith({
      mode: "payment",
      ui_mode: "hosted",
      payment_method_types: ["card", "link"],
      billing_address_collection: "required",
      client_reference_id: "cart_test",
      customer_email: "customer@example.com",
      line_items: [{
        quantity: 2,
        price_data: {
          currency: "eur", unit_amount: 1000,
          product_data: { name: "Item", description: "Description", images: ["https://example.com/item.png"] },
        },
      }],
      discounts: [{ coupon: "coupon_test" }],
      success_url: "https://example.com/success",
      cancel_url: "https://example.com/cancel",
      metadata,
      payment_intent_data: { metadata },
    }, { idempotencyKey: "checkout_test:session" })
    expect(result.id).toBe("cs_test")
  })

  test.each([undefined, "", "invalid", "Test"])("keeps checkout without markers for invalid or absent mode %#", async (environment) => {
    const { provider, createSession } = setup(environment)

    await provider.initiatePayment(input)
    await provider.initiatePayment(input)

    expect(warning).toHaveBeenCalledTimes(1)
    expect(warning).toHaveBeenCalledWith(
      "STRIPE_CHECKOUT_ENVIRONMENT is missing or invalid; Stripe Checkout metadata markers are disabled."
    )
    expect(createSession).toHaveBeenCalledTimes(2)
    expect(createSession.mock.calls[0][0]).toMatchObject({
      client_reference_id: "cart_test",
      metadata: medusaMetadata,
      payment_intent_data: { metadata: medusaMetadata },
    })
    expect(createSession.mock.calls[0][0].metadata).toEqual(medusaMetadata)
    expect(createSession.mock.calls[0][0].payment_intent_data.metadata).toEqual(medusaMetadata)
  })
})
