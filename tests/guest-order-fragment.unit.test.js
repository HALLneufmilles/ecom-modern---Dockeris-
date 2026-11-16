'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('browser helper removes the fragment before returning a valid credential',()=>{
 const context={};vm.runInNewContext(fs.readFileSync('public/js/guest-order-fragment.js','utf8'),context);
 let replacement;
 const value=context.consumeGuestOrderFragment({pathname:'/orders/order_test',search:'',hash:'#'+'a'.repeat(43)},{state:null,replaceState:(_s,_t,path)=>{replacement=path;}});
 assert.equal(replacement,'/orders/order_test');assert.equal(value,'a'.repeat(43));
});
