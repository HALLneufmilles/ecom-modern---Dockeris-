import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { GUEST_ORDER_ACCESS_MODULE } from "../../modules/guest-order-access"
import { createPreparedInternalGuestHandler } from "../guest-internal-prepared"
import { retrieveGuestOrderForAccessToken } from "../guest-order-access"
import { createHmac } from "node:crypto"
const { postgresLimiter } = require("../../modules/guest-order-access/exchange-limits.cjs")

// Simulate only the pauses; exercise the real wait loop and composition.
jest.mock("node:timers/promises", () => ({ setTimeout: jest.fn(async () => {}) }))

jest.mock("../guest-order-access", () => ({ retrieveGuestOrderForAccessToken: jest.fn() }))
jest.mock("../../modules/guest-order-access/internal-auth.cjs", () => ({
  postgresReplayStore: jest.fn(() => ({ claim: async () => true })),
  verify: jest.fn(async () => true),
}))
jest.mock("../../modules/guest-order-access/exchange-limits.cjs", () => ({
  postgresLimiter: jest.fn(() => ({ take: async () => ({ allowed: true }) })),
}))

test("prepared handler connects exchange and session-only order reading", async () => {
  const exchange = jest.fn().mockResolvedValue({ token: "session" })
  const container = { resolve: jest.fn((key: string) => {
    if (key === ContainerRegistrationKeys.PG_CONNECTION) return {}
    if (key === GUEST_ORDER_ACCESS_MODULE) return { exchangeGuestOrderAccessForSession: exchange }
    throw new Error("unexpected dependency")
  }) } as any
  ;(retrieveGuestOrderForAccessToken as jest.Mock).mockResolvedValue({ id: "order_test" })
  const handler = createPreparedInternalGuestHandler(container, "s".repeat(32), "p".repeat(32))
  const request = (path: string, payload: object) => handler({ method: "POST", path, headers: {}, body: Buffer.from(JSON.stringify(payload)) })
  expect((await request("/internal/guest/exchange", { orderId: "order_test", token: "access", clientIp: "192.0.2.1" })).body.session).toEqual({ token: "session" })
  expect(exchange).toHaveBeenCalledWith("order_test", "access")
  expect((await request("/internal/guest/read", { orderId: "order_test", session: "session" })).body.view).toEqual({ id: "order_test" })
  expect(retrieveGuestOrderForAccessToken).toHaveBeenCalledWith(container, "order_test", "session", true)
})

test("refuses identical internal and limiter secrets", () => {
  expect(() => createPreparedInternalGuestHandler({} as any, "s".repeat(32), "s".repeat(32))).toThrow("GUEST_BRIDGE_CONFIGURATION_INVALID")
})

test("first access authenticates the cart proof and only releases a session, never the access token", async () => {
  const previous = process.env.MVDW_GUEST_CART_SECRET
  process.env.MVDW_GUEST_CART_SECRET = "fictional-cart-proof-".repeat(3)
  try {
    const first = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(null)
      .mockResolvedValue({ orderId: "order_fixture", token: "private-access" })
    const exchange = jest.fn().mockResolvedValue({ token: "session-only" })
    const container = { resolve: (key: string) => key === ContainerRegistrationKeys.PG_CONNECTION ? {} : {
      firstGuestOrderAccess: first, exchangeGuestOrderAccessForSession: exchange,
    } } as any
    const handler = createPreparedInternalGuestHandler(container, "i".repeat(32), "p".repeat(32), "f".repeat(32))
    const limiter = postgresLimiter.mock.results.at(-1).value
    const take = jest.spyOn(limiter, "take")
    const payload = Buffer.from(JSON.stringify({ cartId: "cart_fixture", expiresAt: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")
    const signed = "v1." + payload
    const proof = signed + "." + createHmac("sha256", process.env.MVDW_GUEST_CART_SECRET).update(signed).digest("base64url")
    const request = (cartProof: string) => handler({ method: "POST", path: "/internal/guest/first-access", headers: {}, body: Buffer.from(JSON.stringify({ cartId: "cart_fixture", stripeSessionId: "cs_fixture", cartProof, clientIp: "192.0.2.1" })) })
    expect((await request("forged")).body.access).toBeNull()
    expect(first).not.toHaveBeenCalled()
    take.mockClear()
    expect((await request(proof)).body.access).toEqual({ orderId: "order_fixture", session: { token: "session-only" } })
    expect(first).toHaveBeenCalledTimes(3)
    expect(take).toHaveBeenCalledTimes(1)
    expect(exchange).toHaveBeenCalledTimes(1)
    expect(first).toHaveBeenCalledWith("cart_fixture", "cs_fixture", "f".repeat(32))
    expect(exchange).toHaveBeenCalledWith("order_fixture", "private-access")
  } finally {
    if (previous === undefined) delete process.env.MVDW_GUEST_CART_SECRET
    else process.env.MVDW_GUEST_CART_SECRET = previous
  }
})
