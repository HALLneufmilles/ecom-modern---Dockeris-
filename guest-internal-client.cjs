'use strict';
// Client dependencies and secret are injected; no operational configuration.
const {sign}=require('./guest-internal-auth.cjs');
// The endpoint is supplied by the server, never by a browser request. Redirects
// are forbidden so signed bodies and credentials cannot be sent elsewhere.
function createInternalGuestHttpTransport({baseUrl,fetchImpl=globalThis.fetch,timeoutMs=5000}){
 let base;
 try { base=new URL(baseUrl); } catch { throw Error('GUEST_BRIDGE_CONFIGURATION_INVALID'); }
 if(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.pathname!=='/'||base.search||base.hash||typeof fetchImpl!=='function'||!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>30000)throw Error('GUEST_BRIDGE_CONFIGURATION_INVALID');
 return async ({method,path,headers,body})=>{
  if(method!=='POST'||!['/internal/guest/exchange','/internal/guest/read','/internal/guest/first-access'].includes(path)||!Buffer.isBuffer(body))throw Error('GUEST_BRIDGE_REQUEST_INVALID');
  const response=await fetchImpl(new URL(path,base),{method,headers:{...headers,'content-type':'application/json'},body,redirect:'error',signal:AbortSignal.timeout(path==='/internal/guest/first-access'?30000:timeoutMs)});
  const contentLength=Number(response.headers.get('content-length'));
  if(Number.isFinite(contentLength)&&contentLength>65536)throw Error('GUEST_BRIDGE_UNAVAILABLE');
  if(!response.body)throw Error('GUEST_BRIDGE_UNAVAILABLE');
  const chunks=[];let size=0;
  for await(const chunk of response.body){size+=chunk.length;if(size>65536)throw Error('GUEST_BRIDGE_UNAVAILABLE');chunks.push(Buffer.from(chunk));}
  const bytes=Buffer.concat(chunks);
  let payload;
  try { payload=JSON.parse(bytes.toString('utf8')); } catch { throw Error('GUEST_BRIDGE_UNAVAILABLE'); }
  return {status:response.status,body:payload};
 };
}
function createInternalGuestClient({secret,transport}){
 if(typeof transport!=='function')throw Error('GUEST_BRIDGE_CONFIGURATION_INVALID');
 async function call(path,payload){
  const body=Buffer.from(JSON.stringify(payload));
  const headers=sign({secret,method:'POST',path,body});
  const response=await transport({method:'POST',path,headers,body});
  if(response?.status===429 && Number.isInteger(response.body?.retryAfterSeconds) && response.body.retryAfterSeconds>0 && response.body.retryAfterSeconds<=900)return {limited:true,retryAfterSeconds:response.body.retryAfterSeconds};
  if(response?.status!==200||!response.body||typeof response.body!=='object')throw Error('GUEST_BRIDGE_UNAVAILABLE');
  return response.body;
 }
 return {
  firstAccess:async(cartId,stripeSessionId,cartProof,clientIp)=>call('/internal/guest/first-access',{cartId,stripeSessionId,cartProof,clientIp}),
  exchange:async(orderId,token,clientIp)=>call('/internal/guest/exchange',{orderId,token,clientIp}),
  read:async(orderId,session)=>(await call('/internal/guest/read',{orderId,session})).view,
 };
}
module.exports={createInternalGuestClient,createInternalGuestHttpTransport};
