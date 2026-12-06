import type { MedusaNextFunction, MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { STAFF_ACTOR, STAFF_PASSWORD_PROVIDER } from "../modules/staff-password/service"

function restrictStaffAuth(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) {
  let actor: string
  let provider: string
  try {
    const [, , actorSegment = "", providerSegment = ""] = req.originalUrl.split("?")[0].split("/")
    actor = decodeURIComponent(actorSegment)
    provider = decodeURIComponent(providerSegment)
  } catch {
    return res.sendStatus(400)
  }
  if (actor === STAFF_ACTOR || actor === STAFF_PASSWORD_PROVIDER || provider === STAFF_PASSWORD_PROVIDER) {
    return res.sendStatus(404)
  }
  return next()
}

export const staffAuthBoundary = { matcher: "/auth/*", middlewares: [restrictStaffAuth] }
