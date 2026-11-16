'use strict';
// Laboratory adapter; no public route imports this file.
function sessionFromCookie(header) {
  if(typeof header!=='string'||header.length>8192)return null;
  const matches=header.split(';').map(part=>part.trim()).filter(part=>part.startsWith('guest_order_session='));
  if(matches.length!==1)return null;
  const token=matches[0].slice('guest_order_session='.length);
  return /^[A-Za-z0-9_-]{43}$/.test(token)?token:null;
}
function createGuestViewHttp({read}) {
  if(typeof read!=='function')throw Error('INVALID_GUEST_VIEW_CONFIGURATION');
  return async req=>{
    const headers={'Cache-Control':'no-store'};
    if(req.method!=='GET')return {status:405,headers};
    const session=sessionFromCookie(req.headers?.cookie);
    if(!session)return {status:401,headers};
    try {
      const view=await read(req.orderId,session);
      return view?{status:200,headers,body:view}:{status:401,headers};
    } catch { return {status:503,headers}; }
  };
}
module.exports={sessionFromCookie,createGuestViewHttp};
