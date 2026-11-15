import { asValue } from "@medusajs/framework/awilix"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { checkoutProtectionEnabled, withProtectedAdminRefund } from "./checkout-protection"
import { withCartLock } from "./cart-lock"
import { CartCompensation } from "./cart-compensation"

const providerId = "pp_stripe-checkout_stripe-checkout"

export function rejectNativeCheckoutWebhook(req: any, res: any, next: any) {
  const provider = req.params.provider
  if (checkoutProtectionEnabled() && [providerId,providerId.slice(3)].includes(provider)) {
    return res.status(409).json({message:"Use the signed Stripe Checkout endpoint"})
  }
  return next()
}

// Runs after the existing Cart ownership check. Other providers keep their route.
export async function rejectUnprotectedCartCompletion(req: any, res: any, next: any) {
  if (!checkoutProtectionEnabled()) return next()
  try {
    const database = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
    const rows = (await database.raw(
      `SELECT s.id FROM payment_session s JOIN cart_payment_collection cp ON cp.payment_collection_id=s.payment_collection_id
       WHERE cp.cart_id=? AND s.provider_id=? AND cp.deleted_at IS NULL AND s.deleted_at IS NULL LIMIT 1`,
      [req.params.id,providerId]
    )).rows
    if (rows.length) return res.status(409).json({message:"Checkout confirmation is processed by the signed webhook"})
    return next()
  } catch (error) { return next(error) }
}

export async function guardAdminCheckoutRefund(database: any, payment: any, input: any) {
  const native = await payment.retrievePayment(input.payment_id)
  if (native.provider_id !== providerId) return payment.refundPayment(input)
  const carts = (await database.raw(
    "SELECT cart_id FROM cart_payment_collection WHERE payment_collection_id=? AND deleted_at IS NULL",
    [native.payment_collection_id]
  )).rows
  if (carts.length !== 1) throw Object.assign(Error("Refund Cart association uncertain"),{code:"PAYMENT_ASSOCIATION_UNCERTAIN"})
  return withCartLock(database,carts[0].cart_id,()=>database.transaction(async (transaction: any)=>{
    const lock = await transaction.raw("SELECT pg_try_advisory_xact_lock(hashtextextended(?,0)) acquired",["refund:"+native.id])
    if (!lock.rows[0].acquired) throw Object.assign(Error("Refund already running"),{code:"REFUND_IN_PROGRESS"})
    await new CartCompensation(database).assertPaymentReusable(native.id)
    const uncertain=(await database.raw(
      `SELECT a.native_refund_id FROM reconciliation_admin_refund a LEFT JOIN refund r ON r.id=a.native_refund_id AND r.deleted_at IS NULL
       WHERE a.payment_id=? AND (a.stripe_status IS DISTINCT FROM 'succeeded' OR r.id IS NULL) LIMIT 1`,
      [native.id]
    )).rows
    if (uncertain.length) throw Object.assign(Error("Previous Admin refund requires resolution"),{code:"REFUND_REVIEW_REQUIRED"})
    return withProtectedAdminRefund(()=>payment.refundPayment(input),{database,paymentId:native.id})
  }))
}

// Keep native Admin authentication, policy, validation and accounting workflows.
// Intercept only their Payment module refund call.
export function installAdminCheckoutRefundGuard(req: any, _res: any, next: any) {
  if (!checkoutProtectionEnabled()) return next()
  try {
    const database = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION)
    const payment = req.scope.resolve(Modules.PAYMENT)
    req.scope.register({[Modules.PAYMENT]:asValue(new Proxy(payment,{
      get(target,key) {
        if (key === "refundPayment") return (input: any)=>guardAdminCheckoutRefund(database,target,input)
        const value=Reflect.get(target,key,target)
        return typeof value === "function" ? value.bind(target) : value
      },
    }))})
    return next()
  } catch (error) { return next(error) }
}
