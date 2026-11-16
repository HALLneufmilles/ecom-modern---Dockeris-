'use strict';
// Composition only. The caller must supply a transport and explicitly mount the router.
const {createInternalGuestClient,createInternalGuestHttpTransport}=require('./guest-internal-client.cjs');
const {createGuestOrderRouter}=require('./guest-order-router.cjs');

function createPreparedGuestOrderRouter({secret,transport,trustedProxies,origin,secureCookie}) {
  const service=createInternalGuestClient({secret,transport});
  return createGuestOrderRouter({trustedProxies,origin,secureCookie,service});
}
module.exports={createPreparedGuestOrderRouter};

// Fail closed until a later authorized operational configuration. No guest
// payment switch is read or set here. Proxy trust is local to this router.
function createConfiguredGuestOrderRouter(env=process.env){
  try{
    return createPreparedGuestOrderRouter({secret:env.MVDW_GUEST_INTERNAL_SECRET,
      transport:createInternalGuestHttpTransport({baseUrl:env.MVDW_GUEST_INTERNAL_URL}),
      origin:env.MVDW_GUEST_ORDER_ORIGIN,secureCookie:env.MVDW_GUEST_ORDER_ORIGIN?.startsWith('https://'),
      trustedProxies:env.MVDW_GUEST_TRUSTED_PROXIES?JSON.parse(env.MVDW_GUEST_TRUSTED_PROXIES):[],
    });
  }catch{
    const router=require('express').Router();
    router.use((_req,res)=>res.set('Cache-Control','no-store').status(503).json({error:'exchange_unavailable'}));
    return router;
  }
}
module.exports.createConfiguredGuestOrderRouter=createConfiguredGuestOrderRouter;
