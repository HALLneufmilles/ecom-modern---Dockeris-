import { execFileSync } from "child_process"

// Fail closed before constructing ANY SQL connection. Never read DATABASE_URL,
// .env credentials, DB_* fallbacks, or a main Medusa configuration.
export function disposablePostgresConfig(env: NodeJS.ProcessEnv = process.env, inspect = (name: string) => execFileSync("docker", ["inspect", "--format", "{{json .Config.Labels}}|{{json .NetworkSettings.Ports}}|{{json .Mounts}}|{{json .State.Running}}|{{json .Config.Image}}", name], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })) {
  const required = ["MVDW_RECON_TEST_DB", "MVDW_RECON_TEST_CONFIRM", "MVDW_RECON_TEST_HOST", "MVDW_RECON_TEST_PORT", "MVDW_RECON_TEST_USER", "MVDW_RECON_TEST_PASSWORD", "MVDW_RECON_TEST_CONTAINER", "MVDW_RECON_TEST_NONCE"]
  if (required.some(k => !env[k])) throw new Error("All MVDW_RECON_TEST_* variables are mandatory; use the disposable PostgreSQL runner.")
  const name = env.MVDW_RECON_TEST_DB!
  if (!/^mvdw_recon_it_[a-f0-9]{8}$/.test(name) || env.MVDW_RECON_TEST_CONFIRM !== name
    || env.MVDW_RECON_TEST_HOST !== "127.0.0.1" || env.MVDW_RECON_TEST_PORT !== "55439"
    || env.MVDW_RECON_TEST_USER !== "mvdw_recon_test" || !/^mvdw-recon-pg-[a-f0-9]{8}$/.test(env.MVDW_RECON_TEST_CONTAINER!)
    || !/^[a-f0-9]{32}$/.test(env.MVDW_RECON_TEST_NONCE!)) throw new Error("Refusing a non-disposable PostgreSQL target (main DB/5432 forbidden).")
  try {
    const [labels, ports, mounts, running, image] = inspect(env.MVDW_RECON_TEST_CONTAINER!).trim().split("|").map(v => JSON.parse(v))
    if (labels["mvdw.reconciliation.test"] !== env.MVDW_RECON_TEST_NONCE || image !== "postgres:15-alpine" || running !== true
      || mounts.some((m: { Type: string }) => m.Type !== "tmpfs")
      || ports["5432/tcp"]?.length !== 1 || ports["5432/tcp"][0].HostIp !== "127.0.0.1" || ports["5432/tcp"][0].HostPort !== "55439") throw new Error()
  } catch { throw new Error("Disposable Docker identity/port/tmpfs verification failed; no SQL connection allowed.") }
  return { database: name, host: "127.0.0.1", port: 55439, user: "mvdw_recon_test", password: env.MVDW_RECON_TEST_PASSWORD!, ssl: false as const }
}
