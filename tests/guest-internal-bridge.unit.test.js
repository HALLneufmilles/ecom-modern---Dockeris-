'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createInternalGuestClient,createInternalGuestHttpTransport}=require('../guest-internal-client.cjs');
const {createInternalGuestHandler}=require('../medusa/apps/backend/src/modules/guest-order-access/internal-bridge.cjs');
test('internal client and handler authenticate exact request, deny replay and keep secret out of payload',async()=>{
 const secret='x'.repeat(64),seen=new Set(),calls=[];let recorded;
 const handler=createInternalGuestHandler({secret,replayStore:{claim:async nonce=>{if(seen.has(nonce))return false;seen.add(nonce);return true;}},limiter:{take:async(ip,id)=>{calls.push([ip,id]);return {allowed:true};}},exchange:async(...args)=>{calls.push(args);return {token:'s'.repeat(43)};},read:async(id)=>({id})});
 const client=createInternalGuestClient({secret,transport:async req=>{recorded=req;return handler(req);}});
 assert.equal((await client.exchange('order_test','fictional','192.0.2.1')).session.token,'s'.repeat(43));
 assert.deepEqual(calls,[['192.0.2.1','order_test'],['order_test','fictional']]);
 assert.ok(!recorded.body.toString().includes(secret));assert.ok(!JSON.stringify(recorded.headers).includes(secret));
 assert.equal((await handler(recorded)).status,401);
 assert.deepEqual(await client.read('order_test','s'.repeat(43)),{id:'order_test'});
});
test('quota denial and unavailable quota never invoke the guest exchange',async()=>{
 let calls=0,mode='limited';
 const handler=createInternalGuestHandler({secret:'x'.repeat(64),replayStore:{claim:async()=>true},limiter:{take:async()=>{if(mode==='down')throw Error('down');return {allowed:false,retryAfterSeconds:45};}},exchange:async()=>{calls++;},read:async()=>null});
 const client=createInternalGuestClient({secret:'x'.repeat(64),transport:handler});
 assert.deepEqual(await client.exchange('order_test','fictional','192.0.2.1'),{limited:true,retryAfterSeconds:45});
 mode='down';await assert.rejects(client.exchange('order_test','fictional','192.0.2.1'));
 assert.equal(calls,0);
});
test('HTTP transport sends the exact signed bytes to the fixed internal path without following redirects',async()=>{
 let request;
 const transport=createInternalGuestHttpTransport({baseUrl:'http://medusa:9000',fetchImpl:async(url,options)=>{
  request={url,options};return new Response(JSON.stringify({view:{id:'order_test'}}),{status:200});
 }});
 const client=createInternalGuestClient({secret:'x'.repeat(64),transport});
 assert.deepEqual(await client.read('order_test','s'.repeat(43)),{id:'order_test'});
 assert.equal(request.url.href,'http://medusa:9000/internal/guest/read');
 assert.equal(request.options.redirect,'error');
 assert.ok(Buffer.isBuffer(request.options.body));
 const handler=createInternalGuestHandler({secret:'x'.repeat(64),replayStore:{claim:async()=>true},limiter:{take:async()=>({allowed:true})},exchange:async()=>null,read:async(id)=>({id})});
 assert.equal((await handler({method:'POST',path:'/internal/guest/read',headers:request.options.headers,body:request.options.body})).status,200);
 await assert.rejects(transport({method:'POST',path:'/other',headers:{},body:Buffer.from('{}')}));
 assert.throws(()=>createInternalGuestHttpTransport({baseUrl:'http://medusa:9000/path'}));
});
