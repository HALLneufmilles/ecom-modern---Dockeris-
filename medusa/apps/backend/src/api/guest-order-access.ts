import type { MedusaContainer } from "@medusajs/framework/types"
import { getOrderDetailWorkflow } from "@medusajs/medusa/core-flows"
import { GUEST_ORDER_ACCESS_MODULE } from "../modules/guest-order-access"
import type GuestOrderAccessModuleService from "../modules/guest-order-access/service"

type GuestOrderItemSource = {
  product_title?: string | null
  quantity?: number
  thumbnail?: string | null
  title?: string | null
  unit_price?: number
  variant_title?: string | null
}

type GuestOrderSource = {
  currency_code?: string
  customer_id?: string | null
  display_id?: number | null
  fulfillment_status?: string | null
  id: string
  items?: GuestOrderItemSource[]
  payment_status?: string | null
  status?: string
  total?: number
}

export type GuestOrderView = {
  currency_code: string
  display_id: number | null
  fulfillment_status: string | null
  id: string
  items: Array<{
    product_title: string | null
    quantity: number
    thumbnail: string | null
    title: string | null
    unit_price: number
    variant_title: string | null
  }>
  payment_status: string | null
  status: string
  total: number
}

const asFiniteNumber = (value: unknown): number => {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

const projectGuestOrder = (order: GuestOrderSource): GuestOrderView => ({
  id: order.id,
  display_id: order.display_id ?? null,
  status: order.status || "completed",
  payment_status: order.payment_status ?? null,
  fulfillment_status: order.fulfillment_status ?? null,
  currency_code: order.currency_code || "",
  total: asFiniteNumber(order.total),
  items: (order.items || []).map((item) => ({
    product_title: item.product_title ?? null,
    quantity: asFiniteNumber(item.quantity),
    thumbnail: item.thumbnail ?? null,
    title: item.title ?? null,
    unit_price: asFiniteNumber(item.unit_price),
    variant_title: item.variant_title ?? null,
  })),
})

// Internal projection, exposed only through authenticated and limited guest access.
export const retrieveGuestOrderForAccessToken = async (
  container: MedusaContainer,
  orderId: unknown,
  token: unknown,
  useSession = false
): Promise<GuestOrderView | null> => {
  if (typeof orderId !== "string" || !orderId) return null

  const accessService = container.resolve<GuestOrderAccessModuleService>(
    GUEST_ORDER_ACCESS_MODULE
  )
  const verify = () => useSession
    ? accessService.verifyGuestOrderSession(orderId, token)
    : accessService.verifyGuestOrderAccess(orderId, token)
  const accessGranted = await verify()
  if (!accessGranted) return null

  const { result: order } = await getOrderDetailWorkflow(container).run({ input: {
    order_id: orderId,
    fields: ["id", "display_id", "status", "customer_id", "currency_code", "total",
      "payment_collections.*", "fulfillments.*", "items.raw_quantity", "items.detail.raw_fulfilled_quantity",
      "items.product_title", "items.title", "items.variant_title", "items.thumbnail", "items.quantity", "items.unit_price"],
  } }) as { result: GuestOrderSource }

  // Keep the guest and completed constraints at the retrieval boundary as well.
  if (!order || order.id !== orderId || !["pending", "completed"].includes(order.status || "") || order.customer_id || !await verify()) return null

  return projectGuestOrder(order)
}
