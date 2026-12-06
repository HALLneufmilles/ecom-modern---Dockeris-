import { Module } from "@medusajs/framework/utils"
import StoreStaffService from "./service"

export const STORE_STAFF_MODULE = "storeStaff"
export default Module(STORE_STAFF_MODULE, { service: StoreStaffService })
