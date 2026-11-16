'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createGuestExchange}=require('./guest-exchange-candidate.cjs');
test('quota is checked before the guest access service and refusal prevents exchange',async()=>{
  const calls=[];
  let allowed=false;
  const exchange=createGuestExchange({resolveAddress:()=> '192.0.2.1',limiter:{take:async(ip,id)=>{calls.push([ip,id]);return {allowed,retryAfterSeconds:42};}},service:{exchange:async(id,token)=>{calls.push([id,token]);return {token:'fictional'};}}});
  const input={req:{},orderId:'order_example',token:'fictional-access'};
  assert.equal((await exchange(input)).status,429);
  assert.equal(calls.length,1);
  allowed=true;
  assert.equal((await exchange(input)).session.token,'fictional');
  assert.deepEqual(calls[2],['order_example','fictional-access']);
});
