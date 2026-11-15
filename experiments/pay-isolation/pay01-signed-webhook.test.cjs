'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');

test('signed checkout reaches the real provider while cart events retain their own bus',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const medusa=path.resolve(__dirname,'../../medusa');
  const dependency=Module.createRequire(path.join(medusa,'package.json'));
  const {createContainer,asValue}=dependency('@medusajs/framework/awilix');
  const {ContainerRegistrationKeys,Modules}=dependency('@medusajs/framework/utils');
  const container=createContainer();
  t.after(()=>container.dispose());
  const forwarded=[];
  container.register({
    [ContainerRegistrationKeys.QUERY]:asValue({graph:async()=>({data:[{id:'cart_fixture'}]})}),
    [Modules.PAYMENT]:asValue({}),
    [Modules.EVENT_BUS]:asValue({emit:async messages=>forwarded.push(messages)})
  });
  const local=new Map();
  local.set('@medusajs/medusa/core-flows',{updateCartWorkflow:scope=>({
    run:async()=>scope.resolve(Modules.EVENT_BUS).emit([{name:'cart.updated'}])
  })});
  function load(file) {
    const mod=new Module(file);
    mod.filename=file;
    mod.require=id=>local.has(id)?local.get(id):dependency(id);
    let code=fs.readFileSync(file,'utf8');
    if(file.endsWith('.ts')) code=dependency('@swc/core').transformSync(code,{
      jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}
    }).code;
    mod._compile(code,file);
    return mod.exports;
  }
  const src=path.join(medusa,'apps/backend/src');
  local.set('../stripe-reconciliation/refund-recovery',load(path.join(src,'modules/stripe-reconciliation/refund-recovery.ts')));
  local.set('./stripe-provider.js',load(path.join(src,'modules/stripe-checkout/service.ts')));
  local.set('./stripe-webhook.js',load(path.join(src,'api/hooks/stripe-checkout/route.ts')));
  const {signedConfirmation}=load(path.join(__dirname,'pay01-signed-webhook.cjs'));
  const result=await signedConfirmation(container,{cart_id:'cart_fixture',session_id:'payses_fixture'});
  assert.deepEqual(result,{action:'successful',session_id:'payses_fixture',amount:100,currency:'eur'});
  assert.deepEqual(forwarded,[[{name:'cart.updated'}]]);
});
