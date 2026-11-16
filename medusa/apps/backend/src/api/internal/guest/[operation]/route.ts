import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { createPreparedInternalGuestHandler } from "../../../guest-internal-prepared"
const { internalGuestHttpAdapter } = require("../../../../modules/guest-order-access/http-adapter.cjs")

// Signed bytes, not re-serialized parsed JSON. No secret => no usable endpoint.
export const POST: (req: MedusaRequest, res: MedusaResponse) => Promise<unknown> = internalGuestHttpAdapter((req: MedusaRequest) => {
    const secret = process.env.MVDW_GUEST_INTERNAL_SECRET
    const pepper = process.env.MVDW_GUEST_LIMIT_PEPPER
    if (!secret || !pepper) throw Error("internal_unavailable")
    return createPreparedInternalGuestHandler(req.scope, secret, pepper, process.env.MVDW_GUEST_FIRST_ACCESS_SECRET)
})

export const AUTHENTICATE = false
