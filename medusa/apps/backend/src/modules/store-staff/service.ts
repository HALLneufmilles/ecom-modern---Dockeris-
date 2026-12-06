import { randomUUID } from "node:crypto"
import type { IAuthModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, defineJoinerConfig } from "@medusajs/framework/utils"
import type { Connection } from "../stripe-reconciliation/persistence"
import { normalizeStaffIdentifier, STAFF_PASSWORD_PROVIDER } from "../staff-password/service"
import { StaffLifecycle } from "./lifecycle"

type Company = {
  id: string
  contract_limit: number
  name: string
  address: string
  about: string
  phone: string
  email: string
}

type StaffAccount = {
  id: string
  company_id: string
  auth_identity_id: string
  full_name: string
  status: "pending" | "active" | "suspended" | "revoked"
  role: "store_admin"
}

type ProvisioningInput = {
  company: Pick<Company, "name" | "address" | "about" | "phone" | "email">
  identifier: string
  fullName: string
}

export default class StoreStaffService {
  __joinerConfig() {
    return defineJoinerConfig("storeStaff", {
      models: [],
      schema: "type Company { id: ID! }",
      linkableKeys: { company_id: "Company" },
      alias: [{ name: ["company", "companies"], entity: "Company", args: { methodSuffix: "Companies" } }],
    })
  }

  async listCompanies(filters: { id?: string | string[] } = {}) {
    const ids = typeof filters.id === "string" ? [filters.id] : filters.id
    if (ids?.length === 0) return []
    const { rows } = ids === undefined
      ? await this.connection.raw("SELECT id FROM mvdw_company")
      : await this.connection.raw("SELECT id FROM mvdw_company WHERE id = ANY(?::text[])", [ids])
    return rows as { id: string }[]
  }

  private readonly connection: Connection

  constructor(container: Record<string, unknown>) {
    this.connection = container[ContainerRegistrationKeys.PG_CONNECTION] as Connection
  }

  lifecycle(auth: IAuthModuleService) {
    return new StaffLifecycle(this.connection, auth)
  }

  async provision(auth: IAuthModuleService, input: ProvisioningInput) {
    const identifier = normalizeStaffIdentifier(input.identifier)
    if (!identifier || !input.fullName.trim() || !input.company.name.trim()) {
      throw new Error("Company name, full name and a valid dedicated identifier are required.")
    }

    return this.connection.transaction(async (tx) => {
      // Creating the singleton and then locking it serializes quota checks and
      // provisioning, including the first concurrent provisioning requests.
      const { name, address, about, phone, email } = input.company
      await tx.raw(
        `INSERT INTO mvdw_company (id, name, address, about, phone, email, contract_limit)
         VALUES ('mvdw_company', ?, ?, ?, ?, ?, 1) ON CONFLICT (singleton) DO NOTHING`,
        [name, address, about, phone, email],
      )
      const company: Company = (await tx.raw("SELECT * FROM mvdw_company WHERE singleton FOR UPDATE")).rows[0]
      if (company.name !== name) throw new Error("The existing company does not match the provisioning request.")

      const [providerIdentity] = await auth.listProviderIdentities(
        { provider: STAFF_PASSWORD_PROVIDER, entity_id: identifier },
        { relations: ["auth_identity"] },
      )
      const existingIdentity = providerIdentity?.auth_identity
      const existingStaffId = existingIdentity?.app_metadata?.staff_id
      if (providerIdentity && (!existingIdentity || typeof existingStaffId !== "string"
        || existingIdentity.app_metadata?.staff_company_id !== company.id
        || existingIdentity.app_metadata?.staff_provisioned_name !== input.fullName.trim())) {
        throw new Error("This identifier already belongs to a different identity.")
      }

      if (existingIdentity) {
        const account: StaffAccount | undefined = (await tx.raw(
          "SELECT * FROM mvdw_staff_account WHERE auth_identity_id = ?", [existingIdentity.id],
        )).rows[0]
        if (account) {
          if (account.status === "revoked") throw new Error("A revoked account cannot be reused.")
          return { companyId: company.id, accountId: account.id, identifier, status: account.status }
        }
        // An interrupted provisioning may leave a reserved Medusa identity.
        // It is safe to resume only while it has no usable password.
        if (providerIdentity?.provider_metadata?.password) throw new Error("The existing identity is already configured.")
      }

      const { rows } = await tx.raw(
        "SELECT count(*)::integer AS total FROM mvdw_staff_account WHERE company_id = ? AND status <> 'revoked'",
        [company.id],
      )
      if (rows[0].total >= company.contract_limit) throw new Error("The contractual account limit has been reached.")

      const accountId = typeof existingStaffId === "string" ? existingStaffId : `staff_${randomUUID()}`
      const identity = existingIdentity ?? await auth.createAuthIdentities({
        app_metadata: {
          staff_id: accountId,
          staff_company_id: company.id,
          staff_provisioned_name: input.fullName.trim(),
        },
        provider_identities: [{ provider: STAFF_PASSWORD_PROVIDER, entity_id: identifier }],
      })
      await tx.raw(
        `INSERT INTO mvdw_staff_account (id, company_id, auth_identity_id, full_name, role, status)
         VALUES (?, ?, ?, ?, 'store_admin', 'pending')`,
        [accountId, company.id, identity.id, input.fullName.trim()],
      )
      return { companyId: company.id, accountId, identifier, status: "pending" as const }
    })
  }
}
