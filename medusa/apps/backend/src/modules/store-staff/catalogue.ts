import { QueryContext, ContainerRegistrationKeys } from "@medusajs/framework/utils"
import type { MedusaContainer } from "@medusajs/framework"
export const COMPANY_PRODUCT_ENTRY_POINT = "company_product"

export async function readCatalogue(scope: MedusaContainer, companyId: string, regionId: string, productId?: string) {
  const query = scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: links } = await query.graph({
    entity: COMPANY_PRODUCT_ENTRY_POINT,
    fields: ["product_id"],
    filters: { company_id: companyId, ...(productId && { product_id: productId }) },
  })
  if (!links.length) return []
  const { data: [region] } = await query.graph({
    entity: "region", fields: ["id", "currency_code"], filters: { id: regionId },
  })
  if (!region) throw new Error("Store catalogue region unavailable")
  const { data } = await query.graph({
    entity: "product",
    fields: ["id", "title", "subtitle", "description", "status", "thumbnail", "images.url",
      "tags.value", "options.title", "options.values.value", "variants.calculated_price.*"],
    filters: { id: links.map(({ product_id }) => product_id) },
    context: { variants: { calculated_price: QueryContext({ region_id: region.id, currency_code: region.currency_code }) } },
  })
  return data
}
