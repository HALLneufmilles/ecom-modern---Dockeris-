import { AsyncLocalStorage } from "node:async_hooks"
import { paymentAmountMinor } from "./correlate-session"

const protectedCart = new AsyncLocalStorage<{cartId:string;amount?:number;currency?:string}>()
const adminRefund = new AsyncLocalStorage<{database:any;paymentId:string}>()

export const checkoutProtectionEnabled = () => process.env.MVDW_PAY_PROTECTION_ENABLED === "true"

export function assertProtectedCheckout() {
  if (checkoutProtectionEnabled() && !protectedCart.getStore()) {
    throw Object.assign(new Error("Checkout requires protected processing"), { code: "PAY_PROTECTED_ENTRY_REQUIRED" })
  }
}
export function assertProtectedRefund(recovery: unknown) {
  if (checkoutProtectionEnabled() && !recovery && !adminRefund.getStore()) {
    throw Object.assign(Error("Checkout refund requires protected processing"), {code:"PAY_PROTECTED_ENTRY_REQUIRED"})
  }
}
export function currentAdminRefund() { return adminRefund.getStore() }
export function withProtectedAdminRefund<T>(action:()=>Promise<T>,context:{database:any;paymentId:string}) {
  return adminRefund.run(context,action)
}

export function validateProtectedCart(cart: any) {
  const proof = protectedCart.getStore()
  if (!proof || proof.cartId !== cart.id || proof.currency !== cart.currency_code) {
    throw Object.assign(Error("Unprotected Checkout completion"), {code:"PAY_PROTECTED_ENTRY_REQUIRED"})
  }
  if (paymentAmountMinor(String(cart.total), proof.currency!) !== proof.amount) {
    throw Object.assign(Error("Cart total differs from confirmed payment"), {code:"PAYMENT_AMOUNT_MISMATCH"})
  }
}

export function withProtectedCheckout<T>(cartId: string, action: () => Promise<T>,
  expected?: {amount:number;currency:string}): Promise<T> {
  return protectedCart.run({cartId,...expected}, action)
}
