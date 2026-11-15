import { guardAdminCheckoutRefund, rejectNativeCheckoutWebhook, rejectUnprotectedCartCompletion } from "../checkout-entry-guards"
import { assertProtectedRefund } from "../checkout-protection"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

describe("operational Checkout entry guards",()=>{
  const previous=process.env.MVDW_PAY_PROTECTION_ENABLED
  beforeEach(()=>{process.env.MVDW_PAY_PROTECTION_ENABLED="true"})
  afterAll(()=>{
    if (previous===undefined) delete process.env.MVDW_PAY_PROTECTION_ENABLED
    else process.env.MVDW_PAY_PROTECTION_ENABLED=previous
  })
  test("native webhook refuses Checkout but preserves PaymentIntent",()=>{
    const res:any={status:jest.fn().mockReturnThis(),json:jest.fn()}
    const next=jest.fn()
    rejectNativeCheckoutWebhook({params:{provider:"stripe-checkout_stripe-checkout"}},res,next)
    expect(res.status).toHaveBeenCalledWith(409)
    expect(next).not.toHaveBeenCalled()
    rejectNativeCheckoutWebhook({params:{provider:"stripe_stripe"}},res,next)
    expect(next).toHaveBeenCalledTimes(1)
  })
  test("the direct Store completion refuses Checkout without calling the native handler",async()=>{
    const raw=jest.fn().mockResolvedValue({rows:[{id:"payses_fiction"}]})
    const req:any={params:{id:"cart_fiction"},scope:{resolve:(key:string)=>{
      expect(key).toBe(ContainerRegistrationKeys.PG_CONNECTION)
      return {raw}
    }}}
    const res:any={status:jest.fn().mockReturnThis(),json:jest.fn()}
    const next=jest.fn()
    await rejectUnprotectedCartCompletion(req,res,next)
    expect(res.status).toHaveBeenCalledWith(409)
    expect(next).not.toHaveBeenCalled()
    raw.mockResolvedValue({rows:[]})
    await rejectUnprotectedCartCompletion(req,res,next)
    expect(next).toHaveBeenCalledTimes(1)
  })
  function refundFixture(state?:string,acquired=true) {
    const raw=jest.fn(async(sql:string)=>{
      if (sql.includes("pg_try_advisory")) return {rows:[{acquired}]}
      if (sql.includes("FROM cart_payment_collection")) return {rows:[{cart_id:"cart_fiction"}]}
      if (sql.includes("FROM reconciliation_refund_operation")) return {rows:state?[{state}]:[]}
      if (sql.includes("FROM reconciliation_admin_refund")) return {rows:[]}
      throw Error("Unexpected database operation")
    })
    const database:any={raw,transaction:async(fn:any)=>fn({raw})}
    const payment:any={
      retrievePayment:jest.fn(async()=>({id:"pay_fiction",provider_id:"pp_stripe-checkout_stripe-checkout",payment_collection_id:"paycol_fiction"})),
      refundPayment:jest.fn(async()=>{assertProtectedRefund(null);return {id:"pay_fiction"}}),
    }
    return {database,payment}
  }
  test.each(["pending","provider_confirmed","needs_review","completed"])("Admin cannot bypass a %s compensation",async state=>{
    const f=refundFixture(state)
    await expect(guardAdminCheckoutRefund(f.database,f.payment,{payment_id:"pay_fiction"})).rejects.toThrow()
    expect(f.payment.refundPayment).not.toHaveBeenCalled()
  })
  test("Admin contention refuses before the financial operation",async()=>{
    const f=refundFixture(undefined,false)
    await expect(guardAdminCheckoutRefund(f.database,f.payment,{payment_id:"pay_fiction"})).rejects.toMatchObject({code:"CART_OPERATION_IN_PROGRESS"})
    expect(f.payment.refundPayment).not.toHaveBeenCalled()
  })
  test("ordinary Admin refund retains its input and clears its authorization context",async()=>{
    const f=refundFixture()
    const input={payment_id:"pay_fiction",amount:12,created_by:"user_fiction",note:"fictitious"}
    await expect(guardAdminCheckoutRefund(f.database,f.payment,input)).resolves.toEqual({id:"pay_fiction"})
    expect(f.payment.refundPayment).toHaveBeenCalledWith(input)
    expect(()=>assertProtectedRefund(null)).toThrow()
  })
})
