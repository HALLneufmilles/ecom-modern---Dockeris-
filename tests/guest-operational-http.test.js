'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),express=require('express');
const {once}=require('node:events');
const {createPreparedGuestOrderRouter,createConfiguredGuestOrderRouter}=require('../guest-order-prepared.cjs');
const {createInternalGuestHttpTransport}=require('../guest-internal-client.cjs');
const {createInternalGuestHandler}=require('../medusa/apps/backend/src/modules/guest-order-access/internal-bridge.cjs');
const {internalGuestHttpAdapter}=require('../medusa/apps/backend/src/modules/guest-order-access/http-adapter.cjs');
const {sign}=require('../guest-internal-auth.cjs');

async function listen(t,app){
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections();}));
 return 'http://127.0.0.1:'+server.address().port;
}
test('real HTTP BFF/internal boundaries: first return, HttpOnly session, limited view, replay and altered bytes',async t=>{
 const secret='fiction-internal-'.repeat(4),seen=new Set(),calls=[];
 const session={token:'s'.repeat(43),expiresAt:new Date(Date.now()+3600000)};
 const handler=createInternalGuestHandler({secret,replayStore:{claim:async nonce=>{if(seen.has(nonce))return false;seen.add(nonce);return true;}},
  limiter:{take:async()=>({allowed:true})},exchange:async()=>session,read:async(id,token)=>token===session.token?{id,total:10}:null,
  firstAccess:async input=>{calls.push(input);return input.cartProof==='fictional-proof'?{orderId:'order_fixture',session}:null;},
 });
 const internal=express();
 internal.use(express.raw({type:'application/json',limit:'16kb'}));
 internal.post('/internal/guest/:operation',(req,res,next)=>{req.rawBody=req.body;next();},internalGuestHttpAdapter(()=>handler));
 const internalUrl=await listen(t,internal),app=express();
 app.use(express.json());
 let origin;
 app.use('/guest-orders',(req,res,next)=>createPreparedGuestOrderRouter({secret,origin,secureCookie:false,trustedProxies:[],
  transport:createInternalGuestHttpTransport({baseUrl:internalUrl})})(req,res,next));
 origin=await listen(t,app);
 const request=body=>fetch(origin+'/guest-orders/checkout-return',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:'mvdw_guest_cart_proof=fictional-proof','X-Forwarded-For':'203.0.113.9'},body:JSON.stringify(body)});
 const returned=await request({cartId:'cart_fixture',stripeSessionId:'cs_fixture'});
 assert.equal(returned.status,200);assert.deepEqual(await returned.json(),{orderId:'order_fixture'});
 const cookie=returned.headers.get('set-cookie');assert.match(cookie,/HttpOnly; SameSite=Strict/);
 assert.equal(calls[0].clientIp,'127.0.0.1');
 const rejected={method:'POST',headers:{Origin:'http://untrusted.test','Content-Type':'application/json',Cookie:'mvdw_guest_cart_proof=fictional-proof'},body:JSON.stringify({cartId:'cart_fixture',stripeSessionId:'cs_fixture'})};
 assert.equal((await fetch(origin+'/guest-orders/checkout-return',rejected)).status,403);
 assert.equal((await fetch(origin+'/guest-orders/checkout-return',{...rejected,headers:{Origin:origin,'Content-Type':'application/json'}})).status,401);
 assert.equal(calls.length,1);
 const view=await fetch(origin+'/guest-orders/order_fixture',{headers:{Cookie:cookie.split(';')[0]}});
 assert.deepEqual(await view.json(),{id:'order_fixture',total:10});
 assert.equal((await fetch(origin+'/guest-orders/order_fixture')).status,401);
 const body=Buffer.from(JSON.stringify({orderId:'order_fixture',session:session.token}));
 const headers={...sign({secret,method:'POST',path:'/internal/guest/read',body}),'Content-Type':'application/json'};
 assert.equal((await fetch(internalUrl+'/internal/guest/read',{method:'POST',headers,body})).status,200);
 assert.equal((await fetch(internalUrl+'/internal/guest/read',{method:'POST',headers,body})).status,401);
 const fresh={...sign({secret,method:'POST',path:'/internal/guest/read',body}),'Content-Type':'application/json'};
 assert.equal((await fetch(internalUrl+'/internal/guest/read',{method:'POST',headers:fresh,body:Buffer.concat([body,Buffer.from(' ')])})).status,401);
 assert.equal((await fetch(internalUrl+'/internal/guest/read',{method:'POST',headers:{'Content-Type':'application/json'},body})).status,401);
});
test('unconfigured operational router refuses by default over HTTP',async t=>{
 const app=express();app.use('/guest-orders',createConfiguredGuestOrderRouter({}));const url=await listen(t,app);
 const response=await fetch(url+'/guest-orders/order_fixture');assert.equal(response.status,503);
 assert.equal(response.headers.get('cache-control'),'no-store');
});
