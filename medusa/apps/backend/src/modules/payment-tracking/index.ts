import { Module } from "@medusajs/framework/utils"
import PaymentTrackingModuleService from "./service"

export const PAYMENT_TRACKING_MODULE = "paymentTracking"

export default Module(PAYMENT_TRACKING_MODULE, {
  service: PaymentTrackingModuleService,
})
