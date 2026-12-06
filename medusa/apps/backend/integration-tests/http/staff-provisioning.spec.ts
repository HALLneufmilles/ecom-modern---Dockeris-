import { join } from "node:path"
import { randomBytes } from "node:crypto"
import type { AddressInfo } from "node:net"
import type { IAuthModuleService } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import express from "express"
import { STORE_STAFF_MODULE } from "../../src/modules/store-staff"
import type StoreStaffService from "../../src/modules/store-staff/service"
import { STAFF_PASSWORD_PROVIDER } from "../../src/modules/staff-password/service"

const dbName = process.env.MVDW_STAFF_TEST_DB
if (process.env.MVDW_STAFF_TEST_PROVISIONING !== "true"
  || !dbName || !/^mvdw_staff_it_[a-f0-9]{16}$/.test(dbName)
  || process.env.DB_HOST !== "127.0.0.1" || process.env.DB_USERNAME !== "mvdw_staff_test"
  || !/^\d{1,5}$/.test(process.env.DB_PORT ?? "")
  || !/^[a-f0-9]{64}$/.test(process.env.DB_PASSWORD ?? "")
  || process.env.DATABASE_URL !== `postgresql://mvdw_staff_test:${process.env.DB_PASSWORD}@127.0.0.1:${process.env.DB_PORT}/${dbName}`) {
  throw new Error("Run this suite using the disposable staff-auth PostgreSQL launcher with -Provisioning.")
}

const listen = express.application.listen
beforeAll(() => {
  jest.spyOn(express.application, "listen").mockImplementation(function (this: typeof express.application, port: number) {
    return listen.call(this, port, "127.0.0.1")
  })
})
afterAll(() => jest.restoreAllMocks())
jest.setTimeout(180_000)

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
  testSuite: ({ getContainer, dbConnection, api }) => {
    it("reserves one named pending account and replays provisioning without admitting a second account", async () => {
      const container = getContainer()
      const staff = container.resolve<StoreStaffService>(STORE_STAFF_MODULE)
      const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
      const company = { name: "Fixture Company", address: "", about: "", phone: "+33 01 00 00 00 00", email: "" }
      const candidate = { company, identifier: "shop-admin", fullName: "Fixture Administrator" }

      const attempts = await Promise.allSettled([
        staff.provision(auth, candidate),
        staff.provision(auth, { ...candidate, identifier: "shop-admin-second" }),
      ])
      expect(attempts.filter(({ status }) => status === "fulfilled")).toHaveLength(1)
      expect(attempts.filter(({ status }) => status === "rejected")).toHaveLength(1)
      const accepted = attempts.find((result) => result.status === "fulfilled")!
      expect(accepted.value.status).toBe("pending")
      expect(await staff.provision(auth, { ...candidate, identifier: accepted.value.identifier })).toEqual(accepted.value)
      const [identity] = await auth.listProviderIdentities(
        { provider: STAFF_PASSWORD_PROVIDER, entity_id: accepted.value.identifier },
        { relations: ["auth_identity"] },
      )
      expect(identity.provider_metadata?.password).toBeUndefined()
      expect(identity.auth_identity?.app_metadata?.staff_id).toBe(accepted.value.accountId)
      expect((await auth.authenticate(STAFF_PASSWORD_PROVIDER, {
        body: { identifier: accepted.value.identifier, password: "fixture-password" },
      })).success).toBe(false)
    })

    it("activates once, enforces both session deadlines, recovers and revokes access", async () => {
      const container = getContainer()
      const service = container.resolve<StoreStaffService>(STORE_STAFF_MODULE)
      const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
      const identifier = "shop-admin"
      const company = { name: "Fixture Company", address: "", about: "", phone: "+33 01 00 00 00 00", email: "" }
      const { accountId } = await service.provision(auth, { company, identifier, fullName: "Fixture Administrator" })
      const lifecycle = service.lifecycle(auth)
      const password = "first-fixture-password"
      const nextPassword = "second-fixture-password"

      const expiredCode = await lifecycle.issueCode(identifier)
      await dbConnection.raw("UPDATE mvdw_staff_code SET expires_at = now() - interval '1 second' WHERE staff_id = ?", [accountId])
      await expect(lifecycle.activate(identifier, expiredCode, password)).rejects.toMatchObject({ status: 401 })
      const code = await lifecycle.issueCode(identifier)
      const activations = await Promise.allSettled([
        lifecycle.activate(identifier, code, password),
        lifecycle.activate(identifier, code, password),
      ])
      expect(activations.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"])
      const token = await lifecycle.login(identifier, password)
      expect(await lifecycle.profile(token)).toMatchObject({ company })
      await lifecycle.logout(token)
      await expect(lifecycle.profile(token)).rejects.toMatchObject({ status: 401 })

      const idleToken = await lifecycle.login(identifier, password)
      await dbConnection.raw("UPDATE mvdw_staff_session SET idle_expires_at = now() - interval '1 second' WHERE staff_id = ?", [accountId])
      await expect(lifecycle.profile(idleToken)).rejects.toMatchObject({ status: 401 })
      const absoluteToken = await lifecycle.login(identifier, password)
      await dbConnection.raw(
        "UPDATE mvdw_staff_session SET expires_at = now() + interval '10 minutes', idle_expires_at = now() + interval '5 minutes' WHERE staff_id = ?", [accountId],
      )
      await lifecycle.profile(absoluteToken)
      const { rows } = await dbConnection.raw("SELECT EXISTS (SELECT 1 FROM mvdw_staff_session WHERE staff_id = ? AND idle_expires_at = expires_at) AS capped", [accountId])
      expect(rows[0].capped).toBe(true)
      await dbConnection.raw(
        "UPDATE mvdw_staff_session SET expires_at = now() - interval '1 second', idle_expires_at = now() - interval '1 second' WHERE staff_id = ?", [accountId],
      )
      await expect(lifecycle.profile(absoluteToken)).rejects.toMatchObject({ status: 401 })

      const recoveryToken = await lifecycle.login(identifier, password)
      const recoveryCode = await lifecycle.issueCode(identifier)
      await expect(lifecycle.profile(recoveryToken)).rejects.toMatchObject({ status: 401 })
      await expect(lifecycle.login(identifier, password)).rejects.toMatchObject({ status: 401 })
      await lifecycle.activate(identifier, recoveryCode, nextPassword)
      const changeToken = await lifecycle.login(identifier, nextPassword)
      await lifecycle.changePassword(changeToken, nextPassword, password)
      await expect(lifecycle.profile(changeToken)).rejects.toMatchObject({ status: 401 })
      const suspendedToken = await lifecycle.login(identifier, password)
      await lifecycle.setStatus(identifier, "suspended")
      await expect(lifecycle.profile(suspendedToken)).rejects.toMatchObject({ status: 401 })
      await lifecycle.setStatus(identifier, "pending")
      await lifecycle.activate(identifier, await lifecycle.issueCode(identifier), password)
      await expect(lifecycle.profile(suspendedToken)).rejects.toMatchObject({ status: 401 })
      await lifecycle.setStatus(identifier, "revoked")
      await expect(lifecycle.issueCode(identifier)).rejects.toMatchObject({ status: 401 })
    })

    it("protects the storefront and transfers only a dedicated revocable cookie", async () => {
      const container = getContainer()
      const service = container.resolve<StoreStaffService>(STORE_STAFF_MODULE)
      const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
      const identifier = "shop-admin"
      const company = { name: "Fixture Company", address: "", about: "", phone: "", email: "" }
      const password = "staff-fixture-password"
      await service.provision(auth, { company, identifier, fullName: "Fixture Administrator" })
      const lifecycle = service.lifecycle(auth)
      const code = await lifecycle.issueCode(identifier)
      const envNames = ["MVDW_STAFF_INTERNAL_SECRET", "MEDUSA_BACKEND_URL", "STOREFRONT_URL"]
      const previousEnv = envNames.map((name) => [name, process.env[name]] as const)
      const app = express()
      const repoRoot = join(__dirname, "../../../../..")
      const { registerStaffAccess } = require(join(repoRoot, "staff-access.js"))
      const staticPath = join(repoRoot, "public")
      registerStaffAccess(app, staticPath)
      app.use(express.static(staticPath))
      const server = listen.call(app, 0, "127.0.0.1")
      try {
        await new Promise<void>((resolve, reject) => {
          if (server.listening) return resolve()
          server.once("listening", resolve).once("error", reject)
        })
        const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
        const medusaUrl = api.defaults.baseURL?.replace("localhost", "127.0.0.1")
        if (!medusaUrl) throw new Error("Missing isolated Medusa URL.")
        process.env.MVDW_STAFF_INTERNAL_SECRET = randomBytes(32).toString("hex")
        process.env.MEDUSA_BACKEND_URL = medusaUrl
        process.env.STOREFRONT_URL = baseUrl

        const request = (action: string, data?: object, cookie?: string, origin = baseUrl) => fetch(
          `${baseUrl}/seller/access/${action}`,
          {
            method: data ? "POST" : "GET",
            headers: { Origin: origin, "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
            body: data ? JSON.stringify(data) : undefined,
          },
        )
        expect((await fetch(`${baseUrl}/seller`)).status).toBe(200)
        expect((await fetch(`${baseUrl}/addProduct%2ehtml`)).status).toBe(404)
        expect((await fetch(`${baseUrl}/seller`, { method: "POST" })).status).toBe(404)
        expect((await fetch(`${medusaUrl}/internal/staff/login`, { method: "POST" })).status).toBe(404)
        const customerCookies = "medusa_customer_token=fixture; medusa_guest_cart=fixture"
        expect((await request("profile", undefined, customerCookies)).status).toBe(401)
        expect((await request("activate", { identifier, code, password }, undefined, "https://outside.example")).status).toBe(403)
        expect((await request("activate", { identifier, code, password })).status).toBe(204)
        const login = await request("login", { identifier, password }, customerCookies)
        expect(login.status).toBe(204)
        expect(await login.text()).toBe("")
        const [staffCookie] = login.headers.getSetCookie()
        expect(login.headers.getSetCookie()).toHaveLength(1)
        expect(staffCookie).toMatch(/^mvdw_staff_session=[A-Za-z0-9_-]{43}; Path=\/seller; HttpOnly; SameSite=Lax;/)
        const cookies = `${customerCookies}; ${staffCookie.split(";")[0]}`
        const profile = await request("profile", undefined, cookies)
        expect(profile.headers.get("Cache-Control")).toBe("no-store")
        expect(await profile.json()).toMatchObject({ company })
        const logout = await request("logout", {}, cookies)
        expect(logout.status).toBe(204)
        expect(logout.headers.getSetCookie()).toEqual([expect.stringContaining("mvdw_staff_session=;")])
        expect((await request("profile", undefined, cookies)).status).toBe(401)
      } finally {
        for (const [name, value] of previousEnv) {
          if (value === undefined) delete process.env[name]
          else process.env[name] = value
        }
        await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
      }
    })
  },
})
