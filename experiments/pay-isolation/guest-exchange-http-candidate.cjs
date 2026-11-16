'use strict';
// Laboratory adapter: it is not registered on an operational HTTP route.
function createGuestExchangeHttp({exchange,origin,secureCookie,now=()=>Date.now()}) {
  const url=new URL(origin);
  if(url.origin!==origin || !['http:','https:'].includes(url.protocol) || typeof secureCookie!=='boolean' || (url.protocol==='https:'&&!secureCookie) || (url.protocol==='http:'&&(!['localhost','127.0.0.1'].includes(url.hostname)||secureCookie))) throw Error('INVALID_GUEST_HTTP_CONFIGURATION');
  return async function(req) {
    const headers={'Cache-Control':'no-store'};
    if(req.method!=='POST'||req.headers?.origin!==origin) return {status:403,headers,body:{error:'exchange_unavailable'}};
    let result;
    try { result=await exchange({req,orderId:req.orderId,token:req.token}); }
    catch { return {status:503,headers,body:{error:'exchange_unavailable'}}; }
    if(result.status!==200) return {status:result.status,headers:{...headers,...result.headers},body:result.body};
    const session=result.session;
    if(!session) return {status:401,headers,body:{error:'exchange_unavailable'}};
    const expires=+new Date(session.expiresAt);
    const maxAge=Math.floor((expires-now())/1000);
    if(!/^[A-Za-z0-9_-]{43}$/.test(session.token)||!Number.isFinite(maxAge)||maxAge<=0||maxAge>86400) return {status:503,headers,body:{error:'exchange_unavailable'}};
    headers['Set-Cookie']=`guest_order_session=${session.token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secureCookie?'; Secure':''}`;
    return {status:204,headers};
  };
}
module.exports={createGuestExchangeHttp};
