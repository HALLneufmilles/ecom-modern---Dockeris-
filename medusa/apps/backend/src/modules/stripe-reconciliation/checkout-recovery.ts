import type Stripe from "stripe"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { withCartLock } from "./cart-lock"
import { CartCompensation } from "./cart-compensation"
import { withProtectedCheckout } from "./checkout-protection"
import { processCheckoutSession } from "./protected-checkout"

// Only previously verified, durable receipts are eligible. No historical scan
// or new payment/refund policy is introduced by this bounded recovery.
export async function recoverCheckoutReceipts(container:any,stripe:Stripe,mapBilling:any) {
  const database=container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const receipts=(await database.raw(
    "SELECT stripe_session_id,cart_id,payment_session_id FROM reconciliation_checkout_receipt WHERE state='pending' ORDER BY updated_at,stripe_session_id LIMIT 50"
  )).rows
  const results=[]
  for (const receipt of receipts) {
    try {
      await withCartLock(database,receipt.cart_id,async()=>{
        const operations=(await database.raw(
          `SELECT o.state,o.payment_id FROM reconciliation_refund_operation o JOIN payment p ON p.id=o.payment_id
           WHERE p.payment_session_id=? AND o.operation_id='cart_compensation_' || p.id AND p.deleted_at IS NULL`,
          [receipt.payment_session_id]
        )).rows
        if (operations.length>1) throw Object.assign(Error("Compensation association uncertain"),{code:"CHECKOUT_REVIEW_REQUIRED"})
        const operation=operations[0]
        if (operation) {
          if (operation.state==="needs_review") {
            await database.raw("UPDATE reconciliation_checkout_receipt SET state='needs_review',updated_at=now() WHERE stripe_session_id=?",[receipt.stripe_session_id])
            return
          }
          if (operation.state!=="completed") {
            await withProtectedCheckout(receipt.cart_id,()=>new CartCompensation(database).compensate(
              container.resolve("payment"),receipt.cart_id,operation.payment_id
            ))
          }
          await database.raw("UPDATE reconciliation_checkout_receipt SET state='compensated',updated_at=now() WHERE stripe_session_id=?",[receipt.stripe_session_id])
          return
        }
        await processCheckoutSession(container,stripe,receipt.stripe_session_id,mapBilling)
      })
      results.push({sessionId:receipt.stripe_session_id,ok:true})
    } catch (error) {
      const code=/^[A-Z0-9_]{2,64}$/.test(error?.code || "") ? error.code : "CHECKOUT_RECOVERY_FAILED"
      const state=["CHECKOUT_REVIEW_REQUIRED","CHECKOUT_PROOF_INCOMPLETE","CHECKOUT_RECEIPT_CONFLICT","REFUND_REVIEW_REQUIRED"].includes(code) ? "needs_review" : "pending"
      await database.raw("UPDATE reconciliation_checkout_receipt SET state=?,last_code=?,updated_at=now() WHERE stripe_session_id=?",[state,code,receipt.stripe_session_id])
      results.push({sessionId:receipt.stripe_session_id,ok:false,code})
    }
  }
  return results
}
