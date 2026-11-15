import { verifyCheckoutConfirmation } from "../checkout-confirmation"
import { assertProtectedCheckout, assertProtectedRefund, validateProtectedCart, withProtectedCheckout, withProtectedAdminRefund } from "../checkout-protection"

const refs = {
  mvdw_project:"MVDW",mvdw_stripe_environment:"test",medusa_cart_id:"cart_1",
  medusa_payment_collection_id:"paycol_1",medusa_payment_session_id:"payses_1",medusa_expected_total:"1999",
}
function fixture() {
  const session = {
    id:"cs_1",created:1,livemode:false,status:"complete",payment_status:"paid",mode:"payment",
    amount_total:1999,currency:"eur",payment_intent:"pi_1",client_reference_id:"cart_1",metadata:{...refs},
  }
  const rows: Record<string,any[]> = {
    payment_session:[{id:"payses_1",amount:"19.99",currency_code:"eur",provider_id:"pp_stripe-checkout_stripe-checkout",
      payment_collection_id:"paycol_1",data:{id:"cs_1",session_id:"payses_1",cart_id:"cart_1",payment_collection_id:"paycol_1"},metadata:{}}],
    payment_collection:[{id:"paycol_1",amount:"19.99",currency_code:"eur",metadata:{}}],
    cart:[{id:"cart_1",currency_code:"eur",completed_at:null,metadata:{}}],
    cart_payment_collection:[{id:"cp_1",cart_id:"cart_1",payment_collection_id:"paycol_1"}],
    order_cart:[],order_payment_collection:[],
  }
  const stripe:any = {
    accounts:{retrieve:jest.fn(async()=>({id:"acct_1"}))},
    checkout:{sessions:{retrieve:jest.fn(async()=>session)}},
    paymentIntents:{retrieve:jest.fn(async()=>({id:"pi_1",livemode:false,status:"succeeded",amount:1999,amount_received:1999,currency:"eur",latest_charge:"ch_1",metadata:refs}))},
    charges:{retrieve:jest.fn(async()=>({id:"ch_1",livemode:false,status:"succeeded",paid:true,captured:true,amount:1999,amount_captured:1999,amount_refunded:0,refunded:false,currency:"eur",payment_intent:"pi_1"}))},
  }
  const graph=jest.fn(async({entity,pagination}:any)=>({
    data:rows[entity] || [],metadata:{count:(rows[entity] || []).length,skip:pagination.skip,take:pagination.take},
  }))
  return {session,rows,stripe,graph}
}

describe("operational Checkout read-only proof",()=>{
  test("proves the exact stored association and captured amount",async()=>{
    const f=fixture()
    await expect(verifyCheckoutConfirmation(f.graph,f.stripe,"cs_1",f.session as any)).resolves.toMatchObject({
      cartId:"cart_1",paymentSessionId:"payses_1",collectionId:"paycol_1",orderId:null,
    })
    expect(f.graph.mock.calls.every(([request])=>request.withDeleted===true)).toBe(true)
  })
  test.each(["session","cart","collection","provider","amount","currency","ambiguous","missing"])("refuses %s divergence",async kind=>{
    const f=fixture()
    if (kind==="session") f.rows.payment_session[0].data.id="cs_other"
    if (kind==="cart") f.rows.cart_payment_collection[0].cart_id="cart_other"
    if (kind==="collection") f.rows.payment_session[0].payment_collection_id="paycol_other"
    if (kind==="provider") f.rows.payment_session[0].provider_id="pp_stripe_stripe"
    if (kind==="amount") f.rows.payment_collection[0].amount="19.98"
    if (kind==="currency") f.rows.cart[0].currency_code="usd"
    if (kind==="ambiguous") f.rows.cart_payment_collection.push({id:"cp_2",cart_id:"cart_2",payment_collection_id:"paycol_1"})
    if (kind==="missing") f.rows.payment_session=[]
    await expect(verifyCheckoutConfirmation(f.graph,f.stripe,"cs_1",f.session as any)).rejects.toMatchObject({code:"CHECKOUT_PROOF_INCOMPLETE"})
  })
  test("refuses a signed Session substituted for the current API evidence",async()=>{
    const f=fixture()
    await expect(verifyCheckoutConfirmation(f.graph,f.stripe,"cs_1",{...f.session,amount_total:2000} as any)).rejects.toMatchObject({code:"CHECKOUT_EVENT_CONFLICT"})
  })
  test("refuses live mode and unavailable evidence",async()=>{
    const f=fixture()
    f.session.livemode=true
    await expect(verifyCheckoutConfirmation(f.graph,f.stripe,"cs_1")).rejects.toMatchObject({code:"CHECKOUT_LIVE_MODE_REFUSED"})
    f.stripe.accounts.retrieve.mockRejectedValue(Error("unavailable"))
    await expect(verifyCheckoutConfirmation(f.graph,f.stripe,"cs_1")).rejects.toMatchObject({code:"CHECKOUT_SOURCE_UNAVAILABLE"})
  })
})

describe("Checkout execution context",()=>{
  const previous=process.env.MVDW_PAY_PROTECTION_ENABLED
  beforeEach(()=>{process.env.MVDW_PAY_PROTECTION_ENABLED="true"})
  afterAll(()=>{
    if (previous===undefined) delete process.env.MVDW_PAY_PROTECTION_ENABLED
    else process.env.MVDW_PAY_PROTECTION_ENABLED=previous
  })
  test("rejects native entry and validates the total without floating-point rounding",async()=>{
    expect(()=>assertProtectedCheckout()).toThrow("protected processing")
    await withProtectedCheckout("cart_1",async()=>{
      expect(()=>assertProtectedCheckout()).not.toThrow()
      expect(()=>validateProtectedCart({id:"cart_1",currency_code:"eur",total:"19.99"})).not.toThrow()
      expect(()=>validateProtectedCart({id:"cart_1",currency_code:"eur",total:"19.98"})).toThrow("total differs")
      expect(()=>validateProtectedCart({id:"cart_2",currency_code:"eur",total:"19.99"})).toThrow("Unprotected")
    },{amount:1999,currency:"eur"})
    expect(()=>assertProtectedCheckout()).toThrow("protected processing")
  })
  test("Admin context authorizes only refunds and is cleared after failure",async()=>{
    expect(()=>assertProtectedRefund(null)).toThrow("protected processing")
    await expect(withProtectedAdminRefund(async()=>{
      expect(()=>assertProtectedRefund(null)).not.toThrow()
      expect(()=>assertProtectedCheckout()).toThrow("protected processing")
      throw Error("interrupted")
    },{database:{},paymentId:"pay_fiction"})).rejects.toThrow("interrupted")
    expect(()=>assertProtectedRefund(null)).toThrow("protected processing")
    expect(()=>assertProtectedRefund({})).not.toThrow()
  })
})
