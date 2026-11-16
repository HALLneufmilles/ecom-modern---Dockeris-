'use strict';
// Durable PAY receipt and native captures are mandatory, even for completed
// Orders. This query is shared by first issuance, renewal, exchange and reading.
const finalizedSql=`EXISTS (
 SELECT 1 FROM reconciliation_checkout_receipt r
 JOIN order_cart oc ON oc.order_id=r.order_id AND oc.cart_id=r.cart_id AND oc.deleted_at IS NULL
 JOIN cart c ON c.id=r.cart_id AND c.completed_at IS NOT NULL AND c.customer_id IS NULL AND c.deleted_at IS NULL
 JOIN order_payment_collection op ON op.order_id=r.order_id AND op.payment_collection_id=r.payment_collection_id AND op.deleted_at IS NULL
 JOIN cart_payment_collection cp ON cp.cart_id=r.cart_id AND cp.payment_collection_id=r.payment_collection_id AND cp.deleted_at IS NULL
 JOIN payment_collection pc ON pc.id=r.payment_collection_id AND pc.deleted_at IS NULL
 JOIN payment p ON p.payment_collection_id=pc.id AND p.payment_session_id=r.payment_session_id AND p.deleted_at IS NULL
 WHERE r.order_id="order".id AND r.state='completed' AND r.amount_minor>0
 AND r.stripe_account_id ~ '^acct_[A-Za-z0-9]+$'
 AND r.currency="order".currency_code AND r.currency=pc.currency_code AND r.currency=p.currency_code
 AND p.provider_id='pp_stripe-checkout_stripe-checkout' AND p.captured_at IS NOT NULL AND p.canceled_at IS NULL
 AND p.data->>'id'=r.stripe_session_id AND p.data->>'session_id'=r.payment_session_id
 AND p.data->>'cart_id'=r.cart_id AND p.data->>'payment_collection_id'=pc.id
 AND (p.data->>'amount_total')::numeric=r.amount_minor AND p.data->>'currency'=r.currency
 AND (p.data->>'expected_total')::numeric=p.amount AND pc.amount=p.amount
 AND (SELECT COALESCE(sum(x.amount),0) FROM capture x WHERE x.payment_id=p.id AND x.deleted_at IS NULL)=p.amount
 AND NOT EXISTS (SELECT 1 FROM refund x WHERE x.payment_id=p.id AND x.deleted_at IS NULL)
 AND NOT EXISTS (SELECT 1 FROM reconciliation_refund_operation x WHERE x.payment_id=p.id)
 AND NOT EXISTS (SELECT 1 FROM reconciliation_admin_refund x WHERE x.payment_id=p.id)
 AND (SELECT count(*) FROM order_cart x WHERE x.cart_id=r.cart_id AND x.deleted_at IS NULL)=1
 AND (SELECT count(*) FROM order_cart x WHERE x.order_id=r.order_id AND x.deleted_at IS NULL)=1
 AND (SELECT count(*) FROM cart_payment_collection x WHERE x.payment_collection_id=pc.id AND x.deleted_at IS NULL)=1
 AND (SELECT count(*) FROM order_payment_collection x WHERE x.order_id=r.order_id AND x.deleted_at IS NULL)=1
 AND (SELECT count(*) FROM payment x WHERE x.payment_collection_id=pc.id AND x.deleted_at IS NULL)=1
 AND (SELECT count(*) FROM reconciliation_checkout_receipt x WHERE x.order_id=r.order_id)=1
) AS a2_finalized`;
module.exports={finalizedSql};
