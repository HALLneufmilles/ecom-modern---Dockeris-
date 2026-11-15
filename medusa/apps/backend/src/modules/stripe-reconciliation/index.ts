import { Module } from "@medusajs/framework/utils"
import StripeReconciliationModuleService from "./service"

export const STRIPE_RECONCILIATION_MODULE = "stripeReconciliation"
// Module registration exposes storage/migrations only; no loader/subscriber/job.
export default Module(STRIPE_RECONCILIATION_MODULE, { service: StripeReconciliationModuleService })
