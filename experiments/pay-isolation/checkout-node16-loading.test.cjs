'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
const dependency=Module.createRequire(path.resolve(__dirname,'../../medusa/package.json'));
test('actual Checkout lazy bindings load under the project Node16 ts-node configuration',async t=>{
  t.mock.method(require('node:net').Socket.prototype,'connect',()=>assert.fail('Network forbidden'));
  const ts=dependency('typescript');
  const service=dependency('ts-node').register({project:path.resolve(__dirname,'../../medusa/apps/backend/tsconfig.json'),transpileOnly:true});
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'a2-checkout-node16-'));
  const relativeFiles=['src/api/hooks/stripe-checkout/route.ts','src/modules/stripe-checkout/service.ts','src/workflows/hooks/validate-complete-cart-inventory.ts'];
  let tested=0;
  try {
    const directory=path.join(root,'src/modules/stripe-reconciliation');fs.mkdirSync(directory,{recursive:true});
    const fiction='export const processCheckoutEvent=12345,assertProtectedCheckout=12345,assertProtectedRefund=12345,currentAdminRefund=12345,validateProtectedCart=12345;';
    for(const name of ['protected-checkout','checkout-protection'])fs.writeFileSync(path.join(directory,name+'.ts'),fiction);
    for(const relative of relativeFiles) {
      const source=fs.readFileSync(path.resolve(__dirname,'../../medusa/apps/backend',relative),'utf8');
      const ast=ts.createSourceFile(relative,source,ts.ScriptTarget.Latest,true);
      const bindings=[];
      function visit(node){
        if(ts.isVariableDeclaration(node)&&node.initializer&&/^(await import|require)\(/.test(node.initializer.getText(ast))&&/stripe-reconciliation\/(protected-checkout|checkout-protection)/.test(node.initializer.getText(ast)))bindings.push(node);
        ts.forEachChild(node,visit);
      }visit(ast);
      for(const binding of bindings) {
        const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});
        const names=binding.name.elements.map(e=>e.name.getText(ast));
        const code='export async function probe(){const '+binding.getText(ast)+'; return ['+names.join(',')+'];}';
        const loaded=new Module(file);loaded.filename=file;loaded.paths=Module._nodeModulePaths(path.dirname(file));
        loaded._compile(service.compile(code,file),file);
        assert.deepEqual(await loaded.exports.probe(),names.map(()=>12345));tested++;
      }
    }
    assert.equal(tested,6);
  } finally {
    assert.equal(path.dirname(root),os.tmpdir());assert.match(path.basename(root),/^a2-checkout-node16-/);
    fs.rmSync(root,{recursive:true,force:true});
  }
});
