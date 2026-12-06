import { readFile } from "node:fs/promises"
import path from "node:path"
import type { MedusaContainer } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { COMPANY_PRODUCT_ENTRY_POINT } from "../modules/store-staff/catalogue"
import { STORE_STAFF_MODULE } from "../modules/store-staff"
import type StoreStaffService from "../modules/store-staff/service"

export async function assignF14Catalogue(container: MedusaContainer, handles: string[], execute: boolean) {
  const excluded = new Set(["t-shirt", "shorts", "sweatshirt", "sweatpants"])
  if (handles.length !== 30 || new Set(handles).size !== 30
    || handles.some((handle) => typeof handle !== "string" || !handle.trim() || excluded.has(handle))) {
    throw new Error("Expected 30 unique F-14 handles and no seed products.")
  }
  const staff = container.resolve<StoreStaffService>(STORE_STAFF_MODULE)
  const companies = await staff.listCompanies()
  if (companies.length !== 1) throw new Error("Expected one provisioned company.")
  const [company] = companies
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: products } = await query.graph({ entity: "product", fields: ["id", "handle"], filters: { handle: handles } })
  if (products.length !== handles.length || handles.some((handle) => products.filter((p) => p.handle === handle).length !== 1)) {
    throw new Error("Expected exactly one existing product per F-14 handle.")
  }
  const { data: existing } = await query.graph({
    entity: COMPANY_PRODUCT_ENTRY_POINT,
    fields: ["company_id", "product_id"],
    filters: { product_id: products.map(({ id }) => id) },
  })
  if (existing.some(({ company_id }) => company_id !== company.id)) {
    throw new Error("A target product already belongs to another company.")
  }
  const assigned = new Set(existing.map(({ product_id }) => product_id))
  const missing = products.filter(({ id }) => !assigned.has(id))
  if (execute && missing.length) {
    await container.resolve(ContainerRegistrationKeys.LINK).create(missing.map(({ id }) => ({
      storeStaff: { company_id: company.id }, product: { product_id: id },
    })))
  }
  return { companyId: company.id, targets: products.length, existing: assigned.size, missing: missing.length }
}

export default async function assign({ container }: { container: MedusaContainer }) {
  const args = process.argv.slice(2).filter((value) => value.startsWith("--") && value !== "--")
  if (args.length !== 1 || !["--dry-run", "--execute"].includes(args[0])) {
    throw new Error("Use exactly one of --dry-run or --execute.")
  }
  const source = path.join(process.cwd(), "import-data", "catalog-product-metadata.json")
  const targets: { handle: string }[] = JSON.parse(await readFile(source, "utf8"))
  const result = await assignF14Catalogue(container, targets.map(({ handle }) => handle), args[0] === "--execute")
  container.resolve(ContainerRegistrationKeys.LOGGER).info(JSON.stringify({ mode: args[0], ...result }))
}
