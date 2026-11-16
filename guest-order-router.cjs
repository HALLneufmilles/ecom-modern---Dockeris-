'use strict';
// Factory only: server.js does not register this router. Dependencies, origin,
// trusted proxy addresses and the persistent HMAC key must be supplied explicitly.
const express=require('express');
const {clientAddressResolver}=require('./guest-exchange-limits.cjs');

function createGuestOrderRouter({trustedProxies,origin,secureCookie,service}) {
  const configured=new URL(origin);
  if(configured.origin!==origin || !['http:','https:'].includes(configured.protocol) ||
    typeof secureCookie!=='boolean' || (configured.protocol==='https:'&&!secureCookie) ||
    (configured.protocol==='http:'&&(!['localhost','127.0.0.1'].includes(configured.hostname)||secureCookie)) ||
    typeof service?.exchange!=='function'||typeof service?.read!=='function') throw Error('GUEST_ROUTER_CONFIGURATION_INVALID');
  const resolveAddress=clientAddressResolver(trustedProxies),router=express.Router();
  router.use((_req,res,next)=>{res.set('Cache-Control','no-store');res.set('Referrer-Policy','no-referrer');next();});
  const setSession=(res,session)=>{
    const {token,expiresAt}=session||{},remaining=Math.floor((+new Date(expiresAt)-Date.now())/1000);
    if(typeof token!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(token)||!Number.isFinite(remaining)||remaining<=0||remaining>86400)return false;
    res.append('Set-Cookie',`guest_order_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${remaining}${secureCookie?'; Secure':''}`);
    return true;
  };
  // POST after the cross-site Stripe return: no mutation from a navigation GET,
  // no access token in a URL or browser response, and no Customer cookie used.
  router.post('/checkout-return',async(req,res)=>{
    if(req.get('Origin')!==origin)return res.status(403).json({error:'exchange_unavailable'});
    const proofs=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith('mvdw_guest_cart_proof='));
    if(proofs.length!==1)return res.status(401).json({error:'exchange_unavailable'});
    try{
      if(typeof service.firstAccess!=='function')throw Error('unavailable');
      const result=await service.firstAccess(req.body?.cartId,req.body?.stripeSessionId,proofs[0].slice('mvdw_guest_cart_proof='.length),resolveAddress(req));
      if(result?.limited===true){res.set('Retry-After',String(result.retryAfterSeconds));return res.status(429).json({error:'exchange_temporarily_limited'});}
      if(!result?.access)return res.status(401).json({error:'exchange_unavailable'});
      if(!/^order_[A-Za-z0-9_-]{1,120}$/.test(result.access.orderId)||!setSession(res,result.access.session))throw Error('unavailable');
      return res.json({orderId:result.access.orderId});
    }catch{return res.status(503).json({error:'exchange_unavailable'});}
  });
  router.post('/:orderId/exchange',async(req,res)=>{
    if(req.get('Origin')!==origin)return res.status(403).json({error:'exchange_unavailable'});
    let result;
    try { result=await service.exchange(req.params.orderId,req.body?.token,resolveAddress(req)); }
    catch { return res.status(503).json({error:'exchange_unavailable'}); }
    if(result?.limited===true){res.set('Retry-After',String(result.retryAfterSeconds));return res.status(429).json({error:'exchange_temporarily_limited'});}
    if(!result || typeof result!=='object')return res.status(503).json({error:'exchange_unavailable'});
    if(!result.session)return res.status(401).json({error:'exchange_unavailable'});
    if(!setSession(res,result.session))return res.status(503).json({error:'exchange_unavailable'});
    return res.status(204).end();
  });
  router.get('/:orderId',async(req,res)=>{
    const header=req.headers.cookie;
    if(typeof header!=='string'||header.length>8192)return res.sendStatus(401);
    const cookies=header.split(';').map(x=>x.trim()).filter(x=>x.startsWith('guest_order_session='));
    if(cookies.length!==1)return res.sendStatus(401);
    const token=cookies[0].slice('guest_order_session='.length);
    if(!/^[A-Za-z0-9_-]{43}$/.test(token))return res.sendStatus(401);
    try { const view=await service.read(req.params.orderId,token);return view?res.json(view):res.sendStatus(401); }
    catch { return res.sendStatus(503); }
  });
  return router;
}
module.exports={createGuestOrderRouter};
