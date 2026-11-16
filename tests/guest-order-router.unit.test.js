'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),express=require('express');
const {createGuestOrderRouter}=require('../guest-order-router.cjs');
const {createPreparedGuestOrderRouter}=require('../guest-order-prepared.cjs');
function request(router,method,url,headers={},body={}) {
 return new Promise((resolve,reject)=>{
  const req=Object.assign(Object.create(express.request),{method,url,headers,body,socket:{remoteAddress:'192.0.2.8'}});
  const response={headers:{},set(k,v){this.headers[k]=v;return this;},append(k,v){this.headers[k]=v;return this;},status(n){this.statusCode=n;return this;},json(body){resolve({status:this.statusCode||200,body,headers:this.headers});return this;},sendStatus(n){resolve({status:n,headers:this.headers});return this;},end(){resolve({status:this.statusCode||200,headers:this.headers});return this;}};
  router.handle(req,response,error=>error?reject(error):resolve({status:404}));
 });
}
test('inactive router refuses untrusted origin and storage errors before exchange',async()=>{
 let calls=0;
 const router=createGuestOrderRouter({trustedProxies:[],origin:'http://localhost:5000',secureCookie:false,service:{exchange:async()=>{calls++;throw Error('unavailable');},read:async()=>null}});
 assert.equal((await request(router,'POST','/order_test/exchange',{origin:'http://attacker.test'},{token:'x'})).status,403);
 assert.equal((await request(router,'POST','/order_test/exchange',{origin:'http://localhost:5000'},{token:'x'})).status,503);
 assert.equal(calls,1);
 assert.equal((await request(router,'GET','/order_test',{cookie:'guest_order_session='+'a'.repeat(43)+'; guest_order_session='+'b'.repeat(43)})).status,401);
});
test('successful exchange sets an HttpOnly cookie and order reader receives only its session',async()=>{
 const token='s'.repeat(43),access='a'.repeat(43),seen=[];
 const router=createGuestOrderRouter({trustedProxies:[],origin:'http://localhost:5000',secureCookie:false,service:{exchange:async(id,value,ip)=>{seen.push([id,value,ip]);return {session:{token,expiresAt:new Date(Date.now()+3600000)}};},read:async(id,value)=>{seen.push([id,value]);return {id};}}});
 const result=await request(router,'POST','/order_test/exchange',{origin:'http://localhost:5000'},{token:access});
 assert.equal(result.status,204);assert.match(result.headers['Set-Cookie'],/HttpOnly; SameSite=Strict/);assert.equal(result.body,undefined);
 const view=await request(router,'GET','/order_test',{cookie:'guest_order_session='+token});
 assert.equal(view.status,200);assert.deepEqual(view.body,{id:'order_test'});assert.deepEqual(seen,[['order_test',access,'192.0.2.8'],['order_test',token]]);
});
test('prepared composition connects the router to the signed internal client',async()=>{
 const calls=[],token='s'.repeat(43);
 const router=createPreparedGuestOrderRouter({secret:'x'.repeat(64),trustedProxies:[],origin:'http://localhost:5000',secureCookie:false,transport:async req=>{
  calls.push(req);
  return {status:200,body:req.path.endsWith('/exchange')?{session:{token,expiresAt:new Date(Date.now()+3600000)}}:{view:{id:'order_test'}}};
 }});
 assert.equal((await request(router,'POST','/order_test/exchange',{origin:'http://localhost:5000'},{token:'access'})).status,204);
 assert.deepEqual((await request(router,'GET','/order_test',{cookie:'guest_order_session='+token})).body,{id:'order_test'});
 assert.deepEqual(calls.map(call=>call.path),['/internal/guest/exchange','/internal/guest/read']);
 assert.ok(calls.every(call=>typeof call.headers['x-guest-internal-signature']==='string'));
});
