'use strict';
// Independent read-only proof using the deployed readers and scoped catalog data.
// This does not execute the webhook or start another Medusa instance.
const assert=require('node:assert/strict');
const scopes={payment_session:['id'],payment_collection:['id'],cart:['id'],cart_payment_collection:['payment_collection_id'],order_cart:['cart_id'],order_payment_collection:['payment_collection_id'],order:['id']};
function scopedGraph(db) {
  return async request=>{
    assert.equal(request.withDeleted,true);
    const keys=scopes[request.entity];assert.ok(keys);
    assert.deepEqual(Object.keys(request.filters),keys);
    assert.ok(request.fields.every(f=>/^[a-z_]+$/.test(f)));
    const args=keys.map(k=>request.filters[k]);
    assert.ok(args.every(v=>typeof v==='string' && /^[A-Za-z0-9_-]{1,200}$/.test(v)));
    const {skip,take}=request.pagination;
    assert.ok(Number.isSafeInteger(skip)&&skip>=0&&Number.isSafeInteger(take)&&take>0&&take<=1000);
    const where=keys.map((k,i)=>`"${k}"=$${i+1}`).join(' AND '),table='public."'+request.entity+'"';
    const count=Number((await db.query(`SELECT count(*)::int n FROM ${table} WHERE ${where}`,args)).rows[0].n);
    const rows=(await db.query(`SELECT ${request.fields.map(f=>'"'+f+'"').join(',')} FROM ${table} WHERE ${where} ORDER BY id LIMIT $${args.length+1} OFFSET $${args.length+2}`,[...args,take,skip])).rows;
    return {data:rows,metadata:{count,skip,take}};
  };
}
async function diagnose(input) {
  let db,stage='stripe-read';
  try {
    assert.match(input.paymentIntent,/^pi_[A-Za-z0-9]+$/);
    assert.equal(process.env.MVDW_PAY_PROTECTION_ENABLED,'true');assert.ok(/^(sk|rk)_test_/.test(process.env.STRIPE_API_KEY||''));
    const url=new URL(process.env.DATABASE_URL);assert.equal(url.hostname,'postgres');assert.equal(url.pathname,'/medusa');assert.equal(url.username,'mvdw_capture_app');
    const Stripe=require('stripe'),stripe=new Stripe(process.env.STRIPE_API_KEY,{timeout:5000,maxNetworkRetries:0});
    const sessions=await stripe.checkout.sessions.list({payment_intent:input.paymentIntent,limit:2});
    assert.equal(sessions.has_more,false);assert.equal(sessions.data.length,1);
    const session=sessions.data[0];assert.equal(session.livemode,false);assert.equal(session.amount_total,18800);assert.equal(session.currency,'eur');
    stage='deployed-reader-load';
    const fs=require('node:fs'),Module=require('node:module'),swc=require('@swc/core');
    const root='/medusa/apps/backend/src/modules/stripe-reconciliation',cache={};
    const allowed=['stripe-reader','medusa-reader','classify-session','correlate-session','checkout-confirmation'];
    function load(name) {
      assert.ok(allowed.includes(name));if(cache[name])return cache[name].exports;
      const file=root+'/'+name+'.ts',m=new Module(file);m.paths=Module._nodeModulePaths('/medusa');cache[name]=m;
      const native=m.require.bind(m);m.require=id=>id.startsWith('./')?load(id.slice(2)):native(id);
      m._compile(swc.transformSync(fs.readFileSync(file,'utf8'),{jsc:{parser:{syntax:'typescript'},target:'es2021'},module:{type:'commonjs'}}).code,file);
      return m.exports;
    }
    const {StripeReader}=load('stripe-reader'),{MedusaReader}=load('medusa-reader'),{correlateSession}=load('correlate-session');
    stage='scoped-postgres-read';
    db=new (require('pg').Client)({connectionString:url.toString(),connectionTimeoutMillis:5000});await db.connect();
    await db.query("BEGIN READ ONLY; SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s';");
    const sr=new StripeReader(stripe),mr=new MedusaReader(scopedGraph(db));
    const account=await sr.account(),s=await sr.session(session.id);
    if(!account.ok||!s.ok) {
      console.log('A2_PROOF_READERS='+JSON.stringify({account:account.ok?'ok':account.reason,session:s.ok?'ok':s.reason}));
      throw Object.assign(Error(),{code:'CHECKOUT_SOURCE_UNAVAILABLE'});
    }
    const refs=s.value.references;
    assert.ok(refs.cart&&refs.collection&&refs.payment_session);
    const intent=s.value.payment_intent_id?await sr.intent(s.value.payment_intent_id):undefined;
    const charge=intent?.ok&&intent.value.charge_id?await sr.charge(intent.value.charge_id):undefined;
    const evidence={sessions:await mr.paymentSessions({id:refs.payment_session}),collection:await mr.collections(refs.collection),cart:await mr.carts(refs.cart),
      cart_collections:await mr.cartCollections(refs.collection),cart_orders:await mr.cartOrders(refs.cart),collection_orders:await mr.collectionOrders(refs.collection)};
    if(evidence.cart_orders.state==='complete'&&evidence.cart_orders.rows.length===1)evidence.order=await mr.orders(evidence.cart_orders.rows[0].order_id);
    const result=correlateSession({account,expected_account:account.value,expected_livemode:false,session:s,intent,charge},evidence);
    console.log('A2_PROOF_RESULT='+JSON.stringify({status:result.status,reason:result.reason,attribution:result.attribution,financial:{status:result.financial.financial_status,evidence:result.financial.evidence},readings:result.readings.map(r=>({name:r.name,state:r.state,count:r.count,reason:r.reason}))}));
    console.log('A2_PROOF_BILLING='+JSON.stringify({has_address_line:!!session.customer_details?.address?.line1,has_country:!!session.customer_details?.address?.country}));
    await db.query('COMMIT');console.log('A2_PROOF_READ_ONLY=SUCCESS');
    console.log('A2_PROOF_GRAPH_ADAPTER=SCOPED_SQL_NOT_NATIVE_GRAPH');
  }catch(error){console.error('A2_PROOF_FAILED stage='+stage+' code='+(/^[A-Za-z0-9_]{2,64}$/.test(error.code||'')?error.code:'VALIDATION_FAILED'));process.exitCode=1;}
  finally{if(db)await db.end();}
}
module.exports={diagnose,scopedGraph};
