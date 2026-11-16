'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {consumeGuestFragment}=require('./guest-fragment-candidate.cjs');
const {clientAddressResolver}=require('./guest-exchange-limits.cjs');
const {createGuestExchange}=require('./guest-exchange-candidate.cjs');
const {createGuestExchangeHttp}=require('./guest-exchange-http-candidate.cjs');

test('laboratory exchange removes fragment, applies quota and returns only a session cookie',async()=>{
 const access='a'.repeat(43),session='b'.repeat(43),events=[];
 const token=consumeGuestFragment({pathname:'/orders/order_test',search:'',hash:'#'+access},{state:null,replaceState:(_s,_t,path)=>events.push(['history',path])});
 const limiter={take:async(ip,order)=>{events.push(['limit',ip,order]);return {allowed:true,retryAfterSeconds:0};}};
 const service={exchange:async(order,credential)=>{events.push(['exchange',order,credential]);return {token:session,expiresAt:new Date(3600000)};}};
 const exchange=createGuestExchange({resolveAddress:clientAddressResolver(),limiter,service});
 const http=createGuestExchangeHttp({exchange,origin:'http://localhost:5000',secureCookie:false,now:()=>0});
 const response=await http({method:'POST',headers:{origin:'http://localhost:5000','x-forwarded-for':'203.0.113.99'},socket:{remoteAddress:'192.0.2.1'},orderId:'order_test',token});
 assert.deepEqual(events,[['history','/orders/order_test'],['limit','192.0.2.1','order_test'],['exchange','order_test',access]]);
 assert.equal(response.status,204);assert.equal(response.body,undefined);
 assert.match(response.headers['Set-Cookie'],/^guest_order_session=b{43}; HttpOnly; SameSite=Strict;/);
 assert.ok(!JSON.stringify(response).includes(access));
});
