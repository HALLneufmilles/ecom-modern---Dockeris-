'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createGuestViewHttp}=require('./guest-view-http-candidate.cjs');
test('only one valid session cookie reaches the order reader',async()=>{
 const calls=[],token='a'.repeat(43);
 const get=createGuestViewHttp({read:async(id,session)=>{calls.push([id,session]);return id==='order_ok'?{id}:null;}});
 const req={method:'GET',orderId:'order_ok',headers:{cookie:'other=x; guest_order_session='+token}};
 assert.deepEqual((await get(req)).body,{id:'order_ok'});
 assert.deepEqual(calls,[['order_ok',token]]);
 assert.equal((await get({...req,headers:{cookie:req.headers.cookie+'; guest_order_session='+token}})).status,401);
 assert.equal((await get({...req,headers:{cookie:'guest_order_session=invalid'}})).status,401);
 assert.equal((await get({...req,method:'POST'})).status,405);
 assert.equal((await get({...req,orderId:'order_other'})).status,401);
 assert.equal(calls.length,2);
});
