'use strict';
// Called only by a disposable laboratory fixture after creation of a guest order.
const assert=require('node:assert/strict');
const {createGuestAccessLabService}=require('./guest-access/service.js');
const {clientAddressResolver,postgresLimiter}=require('./guest-exchange-limits.cjs');
const {createGuestExchange}=require('./guest-exchange-candidate.cjs');
const {createGuestExchangeHttp}=require('./guest-exchange-http-candidate.cjs');
const {createGuestViewHttp}=require('./guest-view-http-candidate.cjs');
const {consumeGuestFragment}=require('./guest-fragment-candidate.cjs');

async function verifyGuestExchange(container,database,cartId,pepper){
 const row=(await database.raw('SELECT order_id FROM order_cart WHERE cart_id=? AND deleted_at IS NULL',[cartId])).rows[0];
 assert.ok(row?.order_id);
 const service=createGuestAccessLabService(database),access=await service.issue(row.order_id);
 let removed=false;
 const token=consumeGuestFragment({pathname:'/orders/'+row.order_id,search:'',hash:'#'+access.token},{state:null,replaceState:()=>{removed=true;}});
 assert.equal(removed,true);assert.equal(token,access.token);
 const exchange=createGuestExchange({resolveAddress:clientAddressResolver(),limiter:postgresLimiter(database,pepper),service});
 const http=createGuestExchangeHttp({exchange,origin:'http://localhost:5000',secureCookie:false});
 const req={method:'POST',headers:{origin:'http://localhost:5000'},socket:{remoteAddress:'192.0.2.8'},orderId:row.order_id,token};
 const response=await http(req);
 assert.equal(response.status,204);assert.equal(response.body,undefined);
 const cookie=/^guest_order_session=([A-Za-z0-9_-]{43}); HttpOnly; SameSite=Strict;/.exec(response.headers['Set-Cookie']);
 assert.ok(cookie);assert.equal(await service.verifySession(row.order_id,cookie[1]),true);
 assert.ok(!JSON.stringify(response).includes(access.token));
 const scoped=container.createScope();
 scoped.register({guestOrderAccess:require('@medusajs/framework/awilix').asValue({
   verifyGuestOrderSession:(id,session)=>service.verifySession(id,session),
 })});
 try {
   const {retrieveGuestOrderForAccessToken:read}=require('./guest-view.js');
   const httpView=createGuestViewHttp({read:(id,session)=>read(scoped,id,session,true)});
   const request={method:'GET',orderId:row.order_id,headers:{cookie:'guest_order_session='+cookie[1]}};
   const reply=await httpView(request);
   assert.equal(reply.status,200);
   const view=reply.body;
   assert.equal(view?.id,row.order_id);assert.equal(view.payment_status,'captured');
   for(const field of ['email','customer_id','shipping_address','billing_address','payment_collections','metadata'])assert.equal(Object.hasOwn(view,field),false);
   await service.revoke(row.order_id);
   assert.equal((await httpView(request)).status,401);
 } finally { await scoped.dispose(); }
 console.log('PAY_GUEST_HTTP_COOKIE_VIEW=SUCCESS');
}
module.exports={verifyGuestExchange};
