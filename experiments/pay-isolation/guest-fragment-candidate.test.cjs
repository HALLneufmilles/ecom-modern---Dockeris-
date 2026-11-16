'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {consumeGuestFragment}=require('./guest-fragment-candidate.cjs');
test('fragment is removed before returning a valid or invalid token',()=>{
 const calls=[],history={state:{},replaceState:(...args)=>calls.push(args)};
 assert.equal(consumeGuestFragment({pathname:'/order/example',search:'',hash:'#'+'a'.repeat(43)},history),'a'.repeat(43));
 assert.equal(calls[0][2],'/order/example');
 assert.equal(consumeGuestFragment({pathname:'/order/example',search:'?a=1',hash:'#bad'},history),null);
 assert.equal(calls[1][2],'/order/example?a=1');
});
