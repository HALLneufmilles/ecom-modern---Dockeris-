import { defineMiddlewares } from "@medusajs/framework/http"
import { staffAuthBoundary } from "../../../../../src/api/staff-auth-boundary"

export default defineMiddlewares({ routes: [staffAuthBoundary] })
