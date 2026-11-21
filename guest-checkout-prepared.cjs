'use strict';
const {guestCheckoutEnabled}=require('./medusa/apps/backend/src/modules/guest-order-access/checkout-gate.cjs');
function createGuestStripeCheckoutPreparation({requireCheckoutContext,updateMedusaCheckoutDetails,
 retrieveShippingOptions,replaceMedusaCartShippingMethod,retrieveMedusaCart,assertCartInventoryAvailable,
 buildStripeCheckoutProjection,fetchMedusaStore,stripeCheckoutUrl,checkoutEmailForContext,checkoutAddress,
 retrievePaymentProviders,guestCheckoutAllowed=guestCheckoutEnabled}){
 return async (req,res,address)=>{
  const {cart,guestProof,checkoutMode,token,customer}=await requireCheckoutContext(req,res,req.params.cartId);
  if(checkoutMode!=='guest'||token||customer||cart.customer_id||!guestProof)throw Error('GUEST_CHECKOUT_CONTEXT_INVALID');
  if(!guestCheckoutAllowed())throw Object.assign(Error('guest_checkout_payment_not_available'),{status:403});
  await assertCartInventoryAvailable(cart,undefined,guestProof);
  const email=checkoutEmailForContext(req.body.email,null);
  await updateMedusaCheckoutDetails(cart.id,{email,shippingAddress:checkoutAddress(address,null)},undefined,guestProof);
  const shipping=await retrieveShippingOptions(cart.id,undefined,guestProof);
  const selected=shipping.find(option=>option.id===req.body.shippingOptionId);
  if(!selected)throw Error('invalid_shipping_option');
  await replaceMedusaCartShippingMethod(cart.id,selected.id,undefined,guestProof);
  const updated=await retrieveMedusaCart(cart.id,undefined,guestProof);
  await assertCartInventoryAvailable(updated,undefined,guestProof);
  const providers=await retrievePaymentProviders(updated.region_id);
  if(!providers.some(provider=>provider.id==='pp_stripe-checkout_stripe-checkout'))throw Object.assign(Error('stripe_checkout_not_available'),{status:503});
  const projection=buildStripeCheckoutProjection(updated,selected.name);
  const {payment_collection:collection}=await fetchMedusaStore('/store/payment-collections',{
   method:'POST',body:{cart_id:updated.id},guestProof,timeout:15000,
  });
  const provider='pp_stripe-checkout_stripe-checkout';
  const data=await fetchMedusaStore(`/store/payment-collections/${encodeURIComponent(collection.id)}/payment-sessions`,{
   method:'POST',guestProof,timeout:15000,body:{provider_id:provider,data:{...projection,
    cart_id:updated.id,payment_collection_id:collection.id,customer_email:email,
    success_url:stripeCheckoutUrl(`/stripe-checkout/return?guest=1&session_id={CHECKOUT_SESSION_ID}&cart_id=${encodeURIComponent(updated.id)}`,req),
    cancel_url:stripeCheckoutUrl('/checkout?payment_cancelled=true',req),
   }},
  });
  const session=data.payment_collection.payment_sessions?.find(value=>value.provider_id===provider);
  if(!session?.data?.checkout_url)throw Error('stripe_checkout_url_missing');
  return {cart:updated,checkoutUrl:session.data.checkout_url};
 };
}
module.exports={createGuestStripeCheckoutPreparation};
