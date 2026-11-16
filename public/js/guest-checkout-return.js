// Prepared controller. No storefront page loads it before activation approval.
// Uses the existing return page's elements; no design or Customer flow changes.
(function(global){
 'use strict';
 global.confirmGuestCheckoutReturn=async function({cartId,stripeSessionId,fetchImpl=global.fetch}){
  const response=await fetchImpl('/guest-orders/checkout-return',{
   method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({cartId,stripeSessionId}),redirect:'error',
  });
  if(!response.ok)return null;
  const {orderId}=await response.json();
  if(typeof orderId!=='string'||!/^order_[A-Za-z0-9_-]{1,120}$/.test(orderId))return null;
  const view=await fetchImpl('/guest-orders/'+encodeURIComponent(orderId),{credentials:'same-origin',redirect:'error'});
  return view.ok?view.json():null;
 };
})(globalThis);
