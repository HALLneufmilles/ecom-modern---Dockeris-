'use strict';
// Shared by the BFF and Store guards. Only the approved local origin is eligible.
// This switch controls NEW payments, never recovery, finalization or order reads.
function guestCheckoutEnabled(env=process.env){
 return env.NODE_ENV==='development' && env.MVDW_GUEST_CHECKOUT_ENABLED==='local-a2'
  && env.MVDW_GUEST_ORDER_ORIGIN==='http://127.0.0.1:5000';
}
module.exports={guestCheckoutEnabled};
