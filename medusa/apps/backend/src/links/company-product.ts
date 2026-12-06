import ProductModule from "@medusajs/medusa/product"
import { defineLink } from "@medusajs/framework/utils"
import StoreStaffModule from "../modules/store-staff"

export default defineLink(
  StoreStaffModule.linkable.company,
  { linkable: ProductModule.linkable.product, isList: true },
  { database: { table: "mvdw_company_product" } },
)
