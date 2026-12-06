import { join } from "node:path"
import { STAFF_ACTOR, STAFF_PASSWORD_PROVIDER } from "./service"

export const authMethodsPerActor = {
  customer: ["emailpass"],
  user: ["emailpass"],
  [STAFF_ACTOR]: [],
}

export const staffAuthModule = {
  resolve: "@medusajs/medusa/auth",
  options: {
    providers: [
      { resolve: "@medusajs/medusa/auth-emailpass", id: "emailpass" },
      { resolve: join(__dirname, "index"), id: STAFF_PASSWORD_PROVIDER },
    ],
  },
}
