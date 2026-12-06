import { defineConfig } from "@medusajs/framework/utils"
import { authMethodsPerActor, staffAuthModule } from "../../../src/modules/staff-password/config"
import { join } from "node:path"

export default defineConfig({
  admin: { disable: true },
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    databaseDriverOptions: { ssl: false, sslmode: "disable" },
    http: {
      authMethodsPerActor,
      storeCors: "http://127.0.0.1",
      adminCors: "http://127.0.0.1",
      authCors: "http://127.0.0.1",
      jwtSecret: "disposable-staff-auth-test-jwt",
      cookieSecret: "disposable-staff-auth-test-cookie",
    },
  },
  modules: [
    staffAuthModule,
    ...(process.env.MVDW_STAFF_TEST_PROVISIONING === "true"
      ? [{ resolve: join(__dirname, "../../../src/modules/store-staff") }]
      : []),
  ],
})
