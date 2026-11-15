'use strict';
// Explicit module allowlist. No application config, Stripe, R2, plugins or jobs.
const {ModulesDefinition}=require('@medusajs/modules-sdk');
const modules=Object.fromEntries(Object.keys(ModulesDefinition).map(k=>[k,false]));
for(const name of ['cart','order','payment']) modules[name]={resolve:`@medusajs/medusa/${name}`};
if(process.env.A2_FULL_WORKFLOW==='1') {
  for(const name of ['product','customer','region','sales_channel','currency','pricing','promotion','tax','inventory','stock_location','fulfillment','store','locking'])
    modules[name]={resolve:`@medusajs/medusa/${name.replaceAll('_','-')}`};
  const {Modules}=require('@medusajs/framework/utils');
  modules[Modules.WORKFLOW_ENGINE]={resolve:'@medusajs/medusa/workflow-engine-inmemory'};
  modules.event_bus={resolve:'@medusajs/medusa/event-bus-local'};
}
module.exports={projectConfig:{databaseUrl:process.env.DATABASE_URL,
  databaseDriverOptions:{connection:{ssl:false},pool:{min:0,max:8}},
  http:{jwtSecret:'isolated-fiction-only',cookieSecret:'isolated-fiction-only'}},
  modules,plugins:[],admin:{disable:true},featureFlags:{}};
