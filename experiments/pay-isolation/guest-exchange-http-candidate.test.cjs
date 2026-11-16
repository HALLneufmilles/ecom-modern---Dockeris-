'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createGuestExchangeHttp}=require('./guest-exchange-http-candidate.cjs');
test('origin, quota and session handling protect the credential',async()=>{
 let calls=0, response={status:429,headers:{'Retry-After':'23'},body:{error:'limited'}};
 const handler=createGuestExchangeHttp({origin:'http://localhost:5000',secureCookie:false,now:()=>0,exchange:async()=>{calls++;return response;}});
 const req={method:'POST',headers:{origin:'http://localhost:5000'},orderId:'order_test',token:'secret'};
 assert.equal((await handler({...req,headers:{origin:'http://evil.example'}})).status,403);
 assert.equal(calls,0);
 assert.equal((await handler(req)).headers['Retry-After'],'23');
 response={status:200,session:null};assert.equal((await handler(req)).status,401);
 response={status:200,session:{token:'a'.repeat(43),expiresAt:new Date(86400000)}};
 const success=await handler(req);assert.equal(success.status,204);assert.equal(success.body,undefined);
 assert.match(success.headers['Set-Cookie'],/HttpOnly; SameSite=Strict/);
 response={status:200,session:{token:'bad; injected',expiresAt:new Date(86400000)}};
 assert.equal((await handler(req)).status,503);
 assert.throws(()=>createGuestExchangeHttp({origin:'http://example.com',secureCookie:false}));
 assert.throws(()=>createGuestExchangeHttp({origin:'https://example.com',secureCookie:false}));
});
