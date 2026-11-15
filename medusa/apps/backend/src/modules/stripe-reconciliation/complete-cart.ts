import { asValue } from "@medusajs/framework/awilix"
import { completeCartWorkflow } from "@medusajs/medusa/core-flows"
import { Modules } from "@medusajs/framework/utils"
import { CartCompensation,compensationOperationId } from "./cart-compensation"
import { withCartLock } from "./cart-lock"

// Explicit entry point. All completion signals must use this same cart lock.
// The payment is resolved server-side by the caller from the confirmed session.
export async function completeCartWithCompensation(container:any,database:any,cartId:string,paymentId:string) {
  if (!/^cart_[A-Za-z0-9_-]+$/.test(cartId)) throw Error("Invalid completion cart")
  compensationOperationId(paymentId)
  return withCartLock(database,cartId,async()=>{
    const association=await database.raw(
      `SELECT p.id FROM payment p JOIN cart_payment_collection cp
       ON cp.payment_collection_id=p.payment_collection_id
       WHERE p.id=? AND cp.cart_id=? AND p.deleted_at IS NULL AND cp.deleted_at IS NULL`,
      [paymentId,cartId]
    )
    if (association.rows.length!==1) throw Error("Payment does not belong to this cart")
    const recovery=new CartCompensation(database)
    await recovery.assertPaymentReusable(paymentId)
    const native=container.resolve(Modules.PAYMENT)
    const scoped=container.createScope()
    const proxy=new Proxy(native,{
      get(target,name) {
        if(name==="deletePaymentSession") return async (id,...args)=>{
          // Native session replacement deletes in parallel with creation, even
          // when its preceding refund step swallowed an error. Preserve the
          // captured session until the durable compensation has completed.
          const payment=await target.retrievePayment(paymentId)
          if(id===payment.payment_session_id) {
            const operation=(await database.raw(
              "SELECT state FROM reconciliation_refund_operation WHERE operation_id=?",
              [compensationOperationId(paymentId)]
            )).rows[0]
            if(operation && operation.state!=="completed") {
              throw Object.assign(Error("Compensation remains unresolved"),{code:"PAYMENT_COMPENSATION_PENDING"})
            }
          }
          return target.deletePaymentSession(id,...args)
        }
        if(name==="refundPayment") return async input=>{
          if(input.payment_id!==paymentId) throw Error("Unexpected compensation payment")
          const result=await recovery.compensate(native,cartId,paymentId)
          return result.payment
        }
        if(name==="createPaymentSession") return async (...args)=>{
          const operation=(await database.raw(
            "SELECT state FROM reconciliation_refund_operation WHERE operation_id=?",
            [compensationOperationId(paymentId)]
          )).rows[0]
          if(operation) {
            // A replacement Session must belong to the next collection, not
            // to the financial history that has just been compensated.
            throw Object.assign(Error("A new payment attempt requires a new collection"),{
              code:operation.state==="completed"?"PAYMENT_COLLECTION_RETIRED":"PAYMENT_COMPENSATION_PENDING"
            })
          }
          return target.createPaymentSession(...args)
        }
        const value=Reflect.get(target,name,target)
        return typeof value==="function"?value.bind(target):value
      }
    })
    scoped.register({[Modules.PAYMENT]:asValue(proxy)})
    try {
      return await completeCartWorkflow(scoped).run({input:{id:cartId},throwOnError:true})
    } finally {
      await scoped.dispose()
    }
  })
}
