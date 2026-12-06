import { join } from "node:path"
import type { AuthenticationInput, IAuthModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import express from "express"
import { hashStaffPassword, STAFF_PASSWORD_PROVIDER } from "../../src/modules/staff-password/service"

const dbName = process.env.MVDW_STAFF_TEST_DB
if (!dbName || !/^mvdw_staff_it_[a-f0-9]{16}$/.test(dbName)
  || process.env.DB_HOST !== "127.0.0.1"
  || process.env.DB_USERNAME !== "mvdw_staff_test"
  || !/^\d{1,5}$/.test(process.env.DB_PORT ?? "")
  || !/^[a-f0-9]{64}$/.test(process.env.DB_PASSWORD ?? "")
  || process.env.DATABASE_URL !== `postgresql://mvdw_staff_test:${process.env.DB_PASSWORD}@127.0.0.1:${process.env.DB_PORT}/${dbName}`) {
  throw new Error("Run this suite using the disposable staff-auth PostgreSQL launcher.")
}

// Medusa's runner normally binds to every interface. Keep the fixture local.
const listen = express.application.listen
beforeAll(() => {
  jest.spyOn(express.application, "listen").mockImplementation(function (this: typeof express.application, port: number) {
    return listen.call(this, port, "127.0.0.1")
  })
})
afterAll(() => jest.restoreAllMocks())

jest.setTimeout(120_000)
const input = (body: Record<string, string>): AuthenticationInput => ({ body, headers: {}, query: {}, url: "" })

medusaIntegrationTestRunner({
  dbName,
  cwd: join(__dirname, "../fixtures/staff-auth"),
  inApp: true,
  hooks: {
    beforeServerStart: async (container) => {
      const { projectConfig } = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
      projectConfig.databaseDriverOptions = { ssl: false, sslmode: "disable" }
    },
  },
  testSuite: ({ api, getContainer }) => {
    it("uses isolated Auth identities and keeps the personnel provider internal", async () => {
      api.defaults.baseURL = api.defaults.baseURL?.replace("localhost", "127.0.0.1")
      api.defaults.proxy = false
      const auth = getContainer().resolve<IAuthModuleService>(Modules.AUTH)
      const password = "staff-fixture-password"
      const emailPassword = "email-fixture-password"
      const identifier = "shop-admin"
      const staffIdentity = await auth.createAuthIdentities({
        app_metadata: { staff_id: "staff_fixture" },
        provider_identities: [{
          entity_id: identifier, provider: STAFF_PASSWORD_PROVIDER,
          provider_metadata: { password: await hashStaffPassword(password) },
        }],
      })
      const emailIdentity = await auth.register("emailpass", input({ email: identifier, password: emailPassword }))
      expect(emailIdentity.success).toBe(true)
      expect(emailIdentity.authIdentity?.id).not.toBe(staffIdentity.id)

      const login = await auth.authenticate(STAFF_PASSWORD_PROVIDER, input({ identifier: " Shop-Admin ", password }))
      expect(login.success).toBe(true)
      expect(login.authIdentity).toMatchObject({ id: staffIdentity.id, app_metadata: { staff_id: "staff_fixture" } })
      expect(login.authIdentity?.provider_identities?.[0].provider_metadata).toBeUndefined()
      expect((await auth.authenticate(STAFF_PASSWORD_PROVIDER, input({ identifier, password: emailPassword }))).success).toBe(false)
      expect((await auth.authenticate("emailpass", input({ email: identifier, password }))).success).toBe(false)
      expect((await auth.authenticate("emailpass", input({ email: identifier, password: emailPassword }))).success).toBe(true)

      await auth.createAuthIdentities({
        provider_identities: [{
          entity_id: "unlinked", provider: STAFF_PASSWORD_PROVIDER,
          provider_metadata: { password: await hashStaffPassword(password) },
        }],
      })
      expect((await auth.authenticate(STAFF_PASSWORD_PROVIDER, input({ identifier: "unlinked", password }))).success).toBe(false)

      for (const actor of ["staff", "customer", "user", "arbitrary"]) {
        for (const suffix of ["", "/register", "/callback", "/reset-password", "/update"]) {
          const response = await api.post(`/auth/${actor}/staff-password${suffix}`, { identifier: "unlinked", password }, { validateStatus: () => true })
          expect({ path: response.config.url, status: response.status }).toEqual({ path: response.config.url, status: 404 })
        }
      }
      for (const path of ["/auth/staff/providers", "/auth/staff-password/user", "/auth/customer/staff%2Dpassword"]) {
        const response = await api.get(path, { validateStatus: () => true })
        expect(response.status).toBe(404)
      }
      for (const actor of ["customer", "user"]) {
        const { data } = await api.get(`/auth/${actor}/providers`)
        expect(data.providers.map((provider: { id: string }) => provider.id)).toEqual(["emailpass"])
        const email = `${actor}@example.test`
        const response = await api.post(`/auth/${actor}/emailpass/register`, { email, password: emailPassword })
        expect(typeof response.data.token).toBe("string")
      }
    })
  },
})
