import type { ExecArgs, IAuthModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { STORE_STAFF_MODULE } from "../modules/store-staff"
import type StoreStaffService from "../modules/store-staff/service"

export default async function provisionStoreStaff({ container, args }: ExecArgs) {
  const [identifier, fullName, name, address = "", about = "", phone = "", email = ""] = args
  if (!identifier || !fullName || !name || args.length > 7) {
    throw new Error("Usage: provision-store-staff <identifier> <full name> <company> [address] [about] [phone] [commercial email]")
  }
  const staff = container.resolve<StoreStaffService>(STORE_STAFF_MODULE)
  const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
  const result = await staff.provision(auth, { identifier, fullName, company: { name, address, about, phone, email } })
  console.log(`Compte ${result.accountId} · état ${result.status}`)
}
