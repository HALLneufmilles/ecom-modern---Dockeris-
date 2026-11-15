'use strict';
const assert=require('node:assert/strict');
async function diagnose(input) {
  let db,stage='identity';
  try {
    assert.equal(input.orderNumber,40);
    const url=new URL(process.env.DATABASE_URL);
    assert.equal(url.hostname,'postgres');assert.equal(url.pathname,'/medusa');assert.equal(url.username,'mvdw_capture_app');
    db=new (require('pg').Client)({connectionString:url.toString(),connectionTimeoutMillis:5000});await db.connect();
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; SET LOCAL statement_timeout='5s'; SET LOCAL lock_timeout='2s';");
    const emit=(name,rows)=>console.log('A2_ORDER_'+name+'='+JSON.stringify(rows));
    const orders=(await db.query('SELECT id,display_id,currency_code,status FROM public."order" WHERE display_id=$1 AND deleted_at IS NULL',[input.orderNumber])).rows;
    assert.equal(orders.length,1);emit('IDENTITY',orders);
    const id=orders[0].id;stage='association-read';
    const carts=(await db.query('SELECT cart_id FROM order_cart WHERE order_id=$1 AND deleted_at IS NULL',[id])).rows;
    assert.equal(carts.length,1);emit('CART_LINK',carts);
    const collections=(await db.query(`SELECT pc.id,pc.amount,pc.currency_code,pc.status,pc.authorized_amount,pc.captured_amount,pc.refunded_amount
      FROM order_payment_collection op JOIN payment_collection pc ON pc.id=op.payment_collection_id
      WHERE op.order_id=$1 AND op.deleted_at IS NULL AND pc.deleted_at IS NULL`,[id])).rows;
    assert.ok(collections.length>0&&collections.length<=10);emit('COLLECTIONS',collections);
    emit('CART_COLLECTIONS',(await db.query(`SELECT payment_collection_id,(deleted_at IS NOT NULL) AS deleted
      FROM cart_payment_collection WHERE cart_id=$1`,[carts[0].cart_id])).rows);
    const ids=collections.map(pc=>pc.id);
    emit('PAYMENTS',(await db.query(`SELECT p.id,p.payment_collection_id,p.payment_session_id,p.amount,p.currency_code,p.captured_at,p.canceled_at,
      (SELECT COALESCE(sum(c.amount),0) FROM capture c WHERE c.payment_id=p.id AND c.deleted_at IS NULL) AS captured,
      (SELECT COALESCE(sum(r.amount),0) FROM refund r WHERE r.payment_id=p.id AND r.deleted_at IS NULL) AS refunded
      FROM payment p WHERE p.payment_collection_id=ANY($1) AND p.deleted_at IS NULL ORDER BY p.created_at`,[ids])).rows);
    emit('COMPENSATIONS',(await db.query(`SELECT o.operation_id,o.payment_id,o.amount,o.state,e.stripe_refund_id,e.stripe_status
      FROM reconciliation_refund_operation o JOIN payment p ON p.id=o.payment_id
      LEFT JOIN reconciliation_stripe_refund e ON e.operation_id=o.operation_id WHERE p.payment_collection_id=ANY($1)`,[ids])).rows);
    emit('RECEIPTS',(await db.query(`SELECT stripe_session_id,cart_id,payment_collection_id,payment_session_id,amount_minor,state,order_id
      FROM reconciliation_checkout_receipt WHERE cart_id=$1 ORDER BY created_at`,[carts[0].cart_id])).rows);
    stage='native-status-calculation';
    const {getLastPaymentStatus}=require('/medusa/node_modules/@medusajs/core-flows/dist/order/utils/aggregate-status.js');
    emit('NATIVE_STATUS',{payment_status:getLastPaymentStatus({currency_code:orders[0].currency_code,payment_collections:collections})});
    await db.query('COMMIT');console.log('A2_ORDER_READ_ONLY=SUCCESS');
  }catch(error){console.error('A2_ORDER_DIAG_FAILED stage='+stage+' code='+(/^[A-Za-z0-9_]{2,64}$/.test(error.code||'')?error.code:'VALIDATION_FAILED'));process.exitCode=1;}
  finally{if(db)await db.end();}
}
module.exports={diagnose};
