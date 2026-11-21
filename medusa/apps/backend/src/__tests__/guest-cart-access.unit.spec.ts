import { createHmac } from "crypto"
import {
  protectStoreCart,
  protectStoreCartPath,
  protectStoreOrderPath,
  protectStorePaymentCartBody,
  protectPaymentCollection,
  verifyGuestCartProof,
} from "../api/guest-cart-access"

const secret = "unit-test-secret-with-at-least-thirty-two-bytes"
const proofFor = (cartId: string, expiresAt: number) => {
  const payload = Buffer.from(JSON.stringify({ cartId, expiresAt })).toString("base64url")
  const signed = `v1.${payload}`
  return `${signed}.${createHmac("sha256", secret).update(signed).digest("base64url")}`
}

const response = () => {
  const res: any = { status: jest.fn(), json: jest.fn() }
  res.status.mockReturnValue(res)
  return res
}

describe("direct Store guest payment creation", () => {
  it("requires both the local switch and cart proof, and permits only the approved guest provider", async () => {
    const names = ["NODE_ENV", "MVDW_GUEST_CHECKOUT_ENABLED", "MVDW_GUEST_ORDER_ORIGIN", "MVDW_GUEST_CART_SECRET"]
    const previous = names.map(name => process.env[name])
    Object.assign(process.env, { NODE_ENV: "development", MVDW_GUEST_CHECKOUT_ENABLED: "local-a2",
      MVDW_GUEST_ORDER_ORIGIN: "http://127.0.0.1:5000", MVDW_GUEST_CART_SECRET: secret })
    try {
      for (const scenario of ["allowed", "invalid-switch", "wrong-provider", "forged-proof", "other-customer"]) {
        process.env.MVDW_GUEST_CHECKOUT_ENABLED = scenario === "invalid-switch" ? "true" : "local-a2"
        const cart = { id: "cart_fixture", customer_id: scenario === "other-customer" ? "cus_owner" : null }
        const req = {
          originalUrl: "/store/payment-collections/paycol_fixture/payment-sessions",
          body: { provider_id: scenario === "wrong-provider" ? "pp_system_default" : "pp_stripe-checkout_stripe-checkout" },
          scope: { resolve: (key: string) => key === "cart" ? { listCarts: async () => [cart] } : async () => [{ cart_id: cart.id }] },
          headers: { cookie: `mvdw_guest_cart_proof=${scenario === "forged-proof" ? "forged" : proofFor(cart.id, Math.floor(Date.now() / 1000) + 60)}` },
          auth_context: scenario === "other-customer" ? { actor_type: "customer", actor_id: "cus_other" } : undefined,
        }
        const res = response(), next = jest.fn()
        await protectPaymentCollection(req as any, res, next)
        if (scenario === "allowed") expect(next).toHaveBeenCalledTimes(1)
        else {
          expect(next).not.toHaveBeenCalled()
          expect(res.status).toHaveBeenCalledWith(["forged-proof", "other-customer"].includes(scenario) ? 404 : 403)
        }
      }
    } finally {
      names.forEach((name, index) => {
        if (previous[index] === undefined) delete process.env[name]
        else process.env[name] = previous[index]
      })
    }
  })

  it("blocks collections and sessions with the switch closed, while preserving Customer ownership", async () => {
    const previous = process.env.MVDW_GUEST_CHECKOUT_ENABLED
    delete process.env.MVDW_GUEST_CHECKOUT_ENABLED
    const cartSecret = process.env.MVDW_GUEST_CART_SECRET
    process.env.MVDW_GUEST_CART_SECRET = secret
    try {
      for (const customer of [false, true]) {
        const cart = { id: "cart_fixture", customer_id: customer ? "cus_owner" : null }
        const scope = { resolve: (key: string) => key === "cart" ? { listCarts: async () => [cart] } : async () => [{ cart_id: cart.id }] }
        for (const sessions of [false, true]) {
          const req = {
            originalUrl: sessions ? "/store/payment-collections/paycol_fixture/payment-sessions" : "/store/payment-collections",
            body: { cart_id: cart.id, provider_id: "pp_stripe-checkout_stripe-checkout" }, scope,
            headers: { cookie: `mvdw_guest_cart_proof=${proofFor(cart.id, Math.floor(Date.now() / 1000) + 60)}` },
            auth_context: customer ? { actor_type: "customer", actor_id: "cus_owner" } : undefined,
          }
          const res = response(), next = jest.fn()
          await (sessions ? protectPaymentCollection : protectStorePaymentCartBody)(req as any, res, next)
          if (customer) expect(next).toHaveBeenCalledTimes(1)
          else {
            expect(next).not.toHaveBeenCalled()
            expect(res.status).toHaveBeenCalledWith(403)
          }
        }
      }
    } finally {
      if (previous === undefined) delete process.env.MVDW_GUEST_CHECKOUT_ENABLED
      else process.env.MVDW_GUEST_CHECKOUT_ENABLED = previous
      if (cartSecret === undefined) delete process.env.MVDW_GUEST_CART_SECRET
      else process.env.MVDW_GUEST_CART_SECRET = cartSecret
    }
  })
})

describe("Store Cart ownership", () => {
  const previous = process.env.MVDW_GUEST_CART_SECRET

  beforeEach(() => { process.env.MVDW_GUEST_CART_SECRET = secret })
  afterAll(() => {
    if (previous === undefined) delete process.env.MVDW_GUEST_CART_SECRET
    else process.env.MVDW_GUEST_CART_SECRET = previous
  })

  it("accepts a guest proof only for its cart before expiry", () => {
    const now = Date.UTC(2026, 9, 11)
    const proof = proofFor("cart_guest", Math.floor(now / 1000) + 7 * 24 * 60 * 60)
    expect(verifyGuestCartProof(proof, "cart_guest", now)).toBe(true)
    expect(verifyGuestCartProof(proof, "cart_other", now)).toBe(false)
    expect(verifyGuestCartProof(proof, "cart_guest", now + 7 * 24 * 60 * 60 * 1000)).toBe(false)
    expect(verifyGuestCartProof(`${proof.slice(0, -1)}x`, "cart_guest", now)).toBe(false)
  })

  it("allows an authenticated owner and refuses anonymous or different Customers", async () => {
    const listCarts = jest.fn().mockResolvedValue([{ id: "cart_customer", customer_id: "cus_owner" }])
    const next = jest.fn()
    const base = { scope: { resolve: () => ({ listCarts }) }, headers: {} }

    const ownerRes = response()
    await protectStoreCart({ ...base, auth_context: { actor_type: "customer", actor_id: "cus_owner" } } as any, ownerRes, next, "cart_customer")
    expect(next).toHaveBeenCalledTimes(1)
    expect(ownerRes.status).not.toHaveBeenCalled()

    for (const context of [undefined, { actor_type: "customer", actor_id: "cus_other" }]) {
      const res = response()
      await protectStoreCart({ ...base, auth_context: context } as any, res, jest.fn(), "cart_customer")
      expect(res.status).toHaveBeenCalledWith(404)
      expect(res.json).toHaveBeenCalledWith({ message: "Cart not found" })
    }
  })

  it("refuses a guest cart without a matching proof and a transferred cart with an old proof", async () => {
    const expiresAt = Math.floor(Date.now() / 1000) + 60
    const proof = proofFor("cart_guest", expiresAt)
    const listCarts = jest.fn().mockResolvedValue([{ id: "cart_guest", customer_id: null }])
    const base = { originalUrl: "/store/carts/cart_guest/line-items", scope: { resolve: () => ({ listCarts }) } }
    const validReq = { ...base, headers: { cookie: `mvdw_guest_cart_proof=${proof}` } }
    const next = jest.fn()
    await protectStoreCartPath(validReq as any, response(), next)
    expect(next).toHaveBeenCalledTimes(1)

    const missingRes = response()
    await protectStoreCartPath({ ...base, headers: {} } as any, missingRes, jest.fn())
    expect(missingRes.status).toHaveBeenCalledWith(404)

    listCarts.mockResolvedValue([{ id: "cart_guest", customer_id: "cus_owner" }])
    const transferredRes = response()
    await protectStoreCartPath(validReq as any, transferredRes, jest.fn())
    expect(transferredRes.status).toHaveBeenCalledWith(404)
  })

  it("allows only the owning Customer to retrieve a Store Order by ID", async () => {
    const listOrders = jest.fn().mockResolvedValue([{ id: "order_customer", customer_id: "cus_owner" }])
    const base = {
      originalUrl: "/store/orders/order_customer",
      scope: { resolve: () => ({ listOrders }) },
      headers: {},
    }

    const ownerNext = jest.fn()
    await protectStoreOrderPath({
      ...base,
      auth_context: { actor_type: "customer", actor_id: "cus_owner" },
    } as any, response(), ownerNext)
    expect(ownerNext).toHaveBeenCalledTimes(1)

    for (const context of [undefined, { actor_type: "customer", actor_id: "cus_other" }]) {
      const res = response()
      await protectStoreOrderPath({ ...base, auth_context: context } as any, res, jest.fn())
      expect(res.status).toHaveBeenCalledWith(404)
      expect(res.json).toHaveBeenCalledWith({ message: "Order not found" })
    }
  })

  it("keeps an unassociated Order closed until guest token access is implemented", async () => {
    const listOrders = jest.fn().mockResolvedValue([{ id: "order_guest", customer_id: null }])
    const res = response()
    await protectStoreOrderPath({
      originalUrl: "/store/orders/order_guest",
      scope: { resolve: () => ({ listOrders }) },
      headers: {},
      auth_context: { actor_type: "customer", actor_id: "cus_any" },
    } as any, res, jest.fn())

    expect(res.status).toHaveBeenCalledWith(404)
    expect(res.json).toHaveBeenCalledWith({ message: "Order not found" })
  })
})
