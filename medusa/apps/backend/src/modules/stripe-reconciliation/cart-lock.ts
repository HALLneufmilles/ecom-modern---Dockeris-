import { AsyncLocalStorage } from "node:async_hooks"
const held = new AsyncLocalStorage<{database:any;cartId:string}>()

export function ownsCartLock(database:any,cartId:string) {
  const context=held.getStore()
  return context?.database===database && context.cartId===cartId
}

export async function withCartLock(database:any,cartId:string,action:()=>Promise<any>) {
  if (ownsCartLock(database,cartId)) return action()
  return database.transaction(async transaction=>{
    const lock=await transaction.raw(
      "SELECT pg_try_advisory_xact_lock(hashtextextended(?,0)) acquired",
      ["cart-completion:"+cartId]
    )
    if (!lock.rows[0].acquired) {
      throw Object.assign(new Error("Cart operation already running"),{code:"CART_OPERATION_IN_PROGRESS"})
    }
    return held.run({database,cartId},action)
  })
}
