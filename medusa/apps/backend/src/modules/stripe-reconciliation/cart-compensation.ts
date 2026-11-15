import { RefundRecovery } from "./refund-recovery"
import { ownsCartLock } from "./cart-lock"

export function compensationOperationId(paymentId: string) {
  if (!/^pay_[A-Za-z0-9_-]{1,120}$/.test(paymentId)) throw new Error("Invalid compensation payment")
  return "cart_compensation_" + paymentId
}

// Explicit entry point for the approved compensation policy. The caller must
// retain the captured payment identity when the native completion fails.
export class CartCompensation {
  constructor(private readonly database: any) {}

  async assertPaymentReusable(paymentId: string) {
    const result = await this.database.raw(
      "SELECT state FROM reconciliation_refund_operation WHERE operation_id = ?",
      [compensationOperationId(paymentId)]
    )
    if (result.rows.length) {
      const state = result.rows[0].state
      const error = new Error("Payment compensation requires resolution")
      Object.assign(error, {
        code: state === "completed" || state === "provider_confirmed"
          ? "PAYMENT_COMPENSATED" : "PAYMENT_COMPENSATION_PENDING"
      })
      throw error
    }
  }

  async compensate(payment, cartId: string, paymentId: string) {
    if (!/^cart_[A-Za-z0-9_-]+$/.test(cartId)) throw new Error("Invalid compensation cart")
    const operationId = compensationOperationId(paymentId)
    const associated = await this.database.raw(
      `SELECT p.id FROM payment p
       JOIN cart_payment_collection cp ON cp.payment_collection_id = p.payment_collection_id
       WHERE p.id = ? AND cp.cart_id = ? AND p.deleted_at IS NULL AND cp.deleted_at IS NULL`,
      [paymentId, cartId]
    )
    if (associated.rows.length !== 1) throw new Error("Payment does not belong to this cart")
    const native = await payment.retrievePayment(paymentId, {relations:["captures","refunds"]})
    if (!native.captured_at) throw new Error("Compensation requires a captured payment")
    if (Number(native.amount) === 0) return {state:"not_required",payment:native}
    const result = await new RefundRecovery(this.database).refund(payment, {
      operation_id:operationId, payment_id:paymentId, amount:Number(native.amount)
    }, async transaction => {
      const lock = ownsCartLock(this.database,cartId) ? {rows:[{acquired:true}]} : await transaction.raw(
        "SELECT pg_try_advisory_xact_lock(hashtextextended(?,0)) acquired",
        ["cart-completion:" + cartId]
      )
      if (!lock.rows[0].acquired) {
        const error = new Error("Cart operation already running")
        Object.assign(error, {code:"CART_OPERATION_IN_PROGRESS"})
        throw error
      }
      const orders = await transaction.raw(
        "SELECT order_id FROM order_cart WHERE cart_id = ? AND deleted_at IS NULL", [cartId]
      )
      if (orders.rows.length) {
        const error = new Error("An Order already uses this cart payment")
        Object.assign(error, {code:"COMPENSATION_ORDER_EXISTS"})
        throw error
      }
    })
    return {state:"refunded", payment:result}
  }
}
