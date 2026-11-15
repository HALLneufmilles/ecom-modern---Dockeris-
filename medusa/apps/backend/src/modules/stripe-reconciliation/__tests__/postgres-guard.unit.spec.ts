import { disposablePostgresConfig } from "./postgres-test-guard"

const env = { MVDW_RECON_TEST_DB: "mvdw_recon_it_1234abcd", MVDW_RECON_TEST_CONFIRM: "mvdw_recon_it_1234abcd", MVDW_RECON_TEST_HOST: "127.0.0.1", MVDW_RECON_TEST_PORT: "55439", MVDW_RECON_TEST_USER: "mvdw_recon_test", MVDW_RECON_TEST_PASSWORD: "fictitious_test_only", MVDW_RECON_TEST_CONTAINER: "mvdw-recon-pg-1234abcd", MVDW_RECON_TEST_NONCE: "a".repeat(32) }
const inspection = (patch: any = {}) => JSON.stringify({ "mvdw.reconciliation.test": env.MVDW_RECON_TEST_NONCE }) + "|" + JSON.stringify({ "5432/tcp": [{ HostIp: "127.0.0.1", HostPort: "55439" }], ...patch.ports }) + "|" + JSON.stringify(patch.mounts ?? [{ Type: "tmpfs" }]) + "|true|\"postgres:15-alpine\""

it("refuses missing variables, main DB, generic DB name, wrong port/host/user and wrong confirmation before inspection", () => {
  const inspect = jest.fn(() => inspection())
  for (const key of Object.keys(env)) expect(() => disposablePostgresConfig({ ...env, [key]: undefined }, inspect)).toThrow()
  for (const patch of [{ MVDW_RECON_TEST_DB: "medusa" }, { MVDW_RECON_TEST_DB: "mvdw_pay_it_main" }, { MVDW_RECON_TEST_CONFIRM: "other" }, { MVDW_RECON_TEST_PORT: "5432" }, { MVDW_RECON_TEST_HOST: "postgres" }, { MVDW_RECON_TEST_USER: "medusa" }]) expect(() => disposablePostgresConfig({ ...env, ...patch }, inspect)).toThrow()
  expect(inspect).not.toHaveBeenCalled()
})
it("requires the dedicated container identity, loopback binding and absence of persistent mounts", () => {
  expect(() => disposablePostgresConfig(env, () => inspection().replace(env.MVDW_RECON_TEST_NONCE, "wrong"))).toThrow()
  expect(() => disposablePostgresConfig(env, () => inspection({ mounts: [{ Type: "volume" }] }))).toThrow()
  expect(() => disposablePostgresConfig(env, () => inspection({ ports: { "5432/tcp": [{ HostIp: "0.0.0.0", HostPort: "55439" }] } }))).toThrow()
  expect(() => disposablePostgresConfig(env, () => { throw new Error("docker unavailable") })).toThrow()
  expect(disposablePostgresConfig({ ...env, DATABASE_URL: "postgres://ignored.invalid/medusa" }, () => inspection())).toMatchObject({ database: env.MVDW_RECON_TEST_DB, host: "127.0.0.1", port: 55439, user: "mvdw_recon_test" })
})
