import { timingSafeEqual } from "node:crypto"
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import type { IAuthModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { normalizeStaffIdentifier } from "../../../../modules/staff-password/service"
import { STORE_STAFF_MODULE } from "../../../../modules/store-staff"
import { StaffAccessError } from "../../../../modules/store-staff/lifecycle"
import type StoreStaffService from "../../../../modules/store-staff/service"
import { readCatalogue } from "../../../../modules/store-staff/catalogue"

type StaffRequest = {
  identifier?: unknown
  password?: unknown
  code?: unknown
  token?: unknown
  source?: unknown
  currentPassword?: unknown
  productId?: unknown
  regionId?: unknown
}

export async function POST(req: MedusaRequest<StaffRequest>, res: MedusaResponse) {
  res.setHeader("Cache-Control", "no-store")
  const secret = process.env.MVDW_STAFF_INTERNAL_SECRET
  const supplied = req.headers["x-mvdw-staff-internal"]
  if (!secret || !/^[a-f0-9]{64}$/.test(secret) || typeof supplied !== "string"
    || !/^[a-f0-9]{64}$/.test(supplied)
    || !timingSafeEqual(Buffer.from(secret, "hex"), Buffer.from(supplied, "hex"))) {
    return res.sendStatus(404)
  }
  const action = req.params.action
  const body = req.body ?? {}
  const service = req.scope.resolve<StoreStaffService>(STORE_STAFF_MODULE)
  const staff = service.lifecycle(req.scope.resolve<IAuthModuleService>(Modules.AUTH))
  try {
    if (action === "login" || action === "activate" || action === "password") {
      if (typeof body.source !== "string" || !body.source || body.source.length > 64) return res.sendStatus(400)
      await staff.limit(body.source, action, normalizeStaffIdentifier(body.identifier))
    }
    switch (action) {
      case "login":
        return res.json({ token: await staff.login(body.identifier, body.password) })
      case "activate":
        await staff.activate(body.identifier, body.code, body.password)
        break
      case "profile":
        return res.json(await staff.profile(body.token))
      case "catalogue": {
        const company = await staff.catalogueCompany(body.token)
        const { regionId, productId } = body
        if (typeof regionId !== "string" || !/^reg_[a-z0-9]{1,80}$/i.test(regionId)
          || (productId !== undefined && (typeof productId !== "string" || !/^prod_[a-z0-9]{1,80}$/i.test(productId)))) {
          return res.sendStatus(400)
        }
        const products = await readCatalogue(req.scope, company, regionId, productId)
        return productId ? products[0] ? res.json(products[0]) : res.sendStatus(404) : res.json(products)
      }
      case "logout":
        await staff.logout(body.token)
        break
      case "password":
        await staff.changePassword(body.token, body.currentPassword, body.password)
        break
      default:
        return res.sendStatus(404)
    }
    return res.sendStatus(204)
  } catch (error) {
    if (error instanceof StaffAccessError) return res.status(error.status).json({ message: error.message })
    throw error
  }
}
