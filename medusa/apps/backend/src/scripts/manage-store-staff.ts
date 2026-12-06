import type { ExecArgs, IAuthModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { STORE_STAFF_MODULE } from "../modules/store-staff"
import type StoreStaffService from "../modules/store-staff/service"

export default async function manageStoreStaff({ container, args }: ExecArgs) {
  const [action, identifier] = args
  if (!identifier || args.length !== 2 || !["code", "suspend", "reopen", "revoke"].includes(action)) {
    throw new Error("Usage: manage-store-staff <code|suspend|reopen|revoke> <identifier>")
  }
  const service = container.resolve<StoreStaffService>(STORE_STAFF_MODULE)
  const lifecycle = service.lifecycle(container.resolve<IAuthModuleService>(Modules.AUTH))
  if (action === "code") {
    if (!process.stdout.isTTY) throw new Error("A private interactive terminal is required to deliver the temporary code.")
    process.stdout.write(`Code temporaire valable 30 minutes : ${await lifecycle.issueCode(identifier)}\n`)
    return
  }
  await lifecycle.setStatus(identifier, action === "suspend" ? "suspended" : action === "reopen" ? "pending" : "revoked")
  console.log("État du compte mis à jour.")
}
