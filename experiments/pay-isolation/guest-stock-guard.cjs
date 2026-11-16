'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module');
const ts=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'))('typescript');
function stockGuard(source){
  const ast=ts.createSourceFile('server.js',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),found=[];
  for(const node of ast.statements)if(ts.isVariableStatement(node))for(const d of node.declarationList.declarations)
    if(d.name.getText(ast)==='assertCartInventoryAvailable')found.push(d.initializer.getText(ast));
  assert.equal(found.length,1,'Stock entry guard changed; review required');return found[0];
}
module.exports={stockGuard};
