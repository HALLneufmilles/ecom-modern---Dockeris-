import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { GUEST_ORDER_ACCESS_MODULE } from "../modules/guest-order-access"
import type GuestOrderAccessModuleService from "../modules/guest-order-access/service"
import { retrieveGuestOrderForAccessToken } from "./guest-order-access"
import { verifyGuestCartProof } from "./guest-cart-access"

const { createInternalGuestHandler } = require("../modules/guest-order-access/internal-bridge.cjs")
const { postgresReplayStore } = require("../modules/guest-order-access/internal-auth.cjs")
const { postgresLimiter } = require("../modules/guest-order-access/exchange-limits.cjs")
const { waitForFirstAccess } = require("../modules/guest-order-access/first-access-wait.cjs")

// Composition only: no HTTP route, secret, or database migration is activated here.
export function createPreparedInternalGuestHandler(
  container: MedusaContainer, secret: string, limitPepper: string, firstAccessSecret?: string
) {
  if (typeof secret !== "string" || Buffer.byteLength(secret) < 32 ||
      typeof limitPepper !== "string" || Buffer.byteLength(limitPepper) < 32 ||
      secret === limitPepper) throw new Error("GUEST_BRIDGE_CONFIGURATION_INVALID")
  const database = container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const access = container.resolve<GuestOrderAccessModuleService>(GUEST_ORDER_ACCESS_MODULE)
  return createInternalGuestHandler({
    secret,
    replayStore: postgresReplayStore(database),
    limiter: postgresLimiter(database, limitPepper),
    firstAccess: async (input: { cartId: string; stripeSessionId: string; cartProof: string }) => {
      if (!firstAccessSecret || Buffer.byteLength(firstAccessSecret) < 32 ||
          new Set([secret, limitPepper, firstAccessSecret, process.env.MVDW_GUEST_CART_SECRET]).size !== 4 ||
          !verifyGuestCartProof(input.cartProof, input.cartId)) return null
      return waitForFirstAccess(async () => {
        if (!verifyGuestCartProof(input.cartProof, input.cartId)) return null
        const issued = await access.firstGuestOrderAccess(input.cartId, input.stripeSessionId, firstAccessSecret)
        if (!issued) return null
        const session = await access.exchangeGuestOrderAccessForSession(issued.orderId, issued.token)
        return session ? { orderId: issued.orderId, session } : null
      })
    },
    exchange: (orderId: string, token: unknown) => access.exchangeGuestOrderAccessForSession(orderId, token),
    read: (orderId: string, session: unknown) => retrieveGuestOrderForAccessToken(container, orderId, session, true),
  })
}
