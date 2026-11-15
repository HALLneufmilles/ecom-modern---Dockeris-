'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createRequire}=require('node:module');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

test('full-workflow config registers the engine under its native shared-container definition',()=>{
  const resolveFromBackend=createRequire(path.resolve(__dirname,'../../medusa/package.json'));
  const {ModulesDefinition}=resolveFromBackend('@medusajs/modules-sdk');
  const {Modules}=resolveFromBackend('@medusajs/framework/utils');
  const config=fs.readFileSync(path.join(__dirname,'medusa-isolated-config.cjs'),'utf8');
  for(const enabled of [false,true]) {
    const target={exports:{}};
    vm.runInNewContext(config,{module:target,require:resolveFromBackend,process:{env:{A2_FULL_WORKFLOW:enabled?'1':'0'}}});
    const registrations=target.exports.modules;
    assert.ok(Object.keys(registrations).every(name=>Object.hasOwn(ModulesDefinition,name)));
    if(enabled) {
      assert.equal(registrations[Modules.WORKFLOW_ENGINE].resolve,'@medusajs/medusa/workflow-engine-inmemory');
      assert.equal(ModulesDefinition[Modules.WORKFLOW_ENGINE].__passSharedContainer,true);
    } else assert.equal(registrations[Modules.WORKFLOW_ENGINE],false);
  }
});
