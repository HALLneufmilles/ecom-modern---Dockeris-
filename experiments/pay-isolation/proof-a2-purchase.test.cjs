'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scopedGraph}=require('./proof-a2-purchase.cjs');
test('proof SQL adapter rejects scope widening and exposes only bounded reads',async()=>{
  const calls=[];
  const graph=scopedGraph({query:async(sql,args)=>{calls.push({sql,args});return {rows:sql.includes('count(*)')?[{n:1}]:[{id:'payses_fiction'}]};}});
  const request={entity:'payment_session',filters:{id:'payses_fiction'},withDeleted:true,fields:['id'],pagination:{skip:0,take:100}};
  assert.deepEqual(await graph(request),{data:[{id:'payses_fiction'}],metadata:{count:1,skip:0,take:100}});
  assert.ok(calls.every(c=>c.sql.startsWith('SELECT')&&c.sql.includes('WHERE "id"=$1')));
  for(const invalid of [{...request,entity:'customer'},{...request,filters:{}},{...request,fields:['*']},{...request,withDeleted:false}])await assert.rejects(graph(invalid));
  assert.equal(calls.length,2);
});
