import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { checkoutProtectionEnabled } from "../modules/stripe-reconciliation/checkout-protection"

export default async function validateProtectedCheckout({container}:{container:MedusaContainer}) {
  if (!checkoutProtectionEnabled()) return
  if (process.env.STRIPE_CHECKOUT_ENVIRONMENT!=="test" ||
      !/^(sk|rk)_test_/.test(process.env.STRIPE_API_KEY || "") || !process.env.STRIPE_WEBHOOK_SECRET) {
    throw Error("Protected Checkout requires complete Stripe test configuration")
  }
  const database=container.resolve(ContainerRegistrationKeys.PG_CONNECTION)
  const identity=(await database.raw(
    `SELECT r.rolsuper,r.rolcreaterole,r.rolcreatedb,
     has_schema_privilege(current_user,'public','CREATE') ddl,
     EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relkind IN ('r','p') AND c.relowner=r.oid) owns_tables
     FROM pg_catalog.pg_roles r WHERE r.rolname=current_user`
  )).rows[0]
  if (!identity || identity.rolsuper || identity.rolcreaterole || identity.rolcreatedb || identity.ddl || identity.owns_tables) {
    throw Error("Protected Checkout requires a restricted application PostgreSQL role")
  }
  for (const table of ["reconciliation_checkout_receipt","reconciliation_refund_operation","reconciliation_stripe_refund","reconciliation_admin_refund"]) {
    // Identifiers are a fixed source allowlist.
    await database.raw('SELECT * FROM public.'+table+' LIMIT 0')
  }
  const capture=(await database.raw(
    `SELECT count(*)::int n FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid
     JOIN pg_catalog.pg_namespace s ON s.oid=c.relnamespace WHERE s.nspname='public'
     AND c.relname IN ('cart','order','payment_collection','payment_session','cart_payment_collection','order_cart','order_payment_collection')
     AND t.tgname IN ('reconciliation_capture_rows','reconciliation_capture_truncate') AND t.tgenabled='A'`
  )).rows[0]
  if (capture.n!==14) throw Error("Protected Checkout capture triggers are incomplete")
}
