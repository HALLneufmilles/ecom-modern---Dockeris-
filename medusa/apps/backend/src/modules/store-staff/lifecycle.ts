import { createHash, randomBytes } from "node:crypto"
import type { IAuthModuleService } from "@medusajs/framework/types"
import type { Connection, Sql } from "../stripe-reconciliation/persistence"
import { hashStaffPassword, normalizeStaffIdentifier, STAFF_PASSWORD_PROVIDER } from "../staff-password/service"

export class StaffAccessError extends Error {
  constructor(readonly status: 400 | 401 | 429 = 401) {
    super(status === 429 ? "Too many attempts." : "Staff access refused.")
  }
}

const secret = () => randomBytes(32).toString("base64url")
const digest = (value: string) => createHash("sha256").update(value).digest("hex")
const isToken = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value)

type Staff = {
  id: string
  company_id: string
  auth_identity_id: string
  full_name: string
  role: "store_admin"
  status: "pending" | "active" | "suspended" | "revoked"
}

export class StaffLifecycle {
  constructor(private readonly db: Connection, private readonly auth: IAuthModuleService) {}

  async limit(source: string, operation: string, identifier: string | undefined) {
    const allowed = await this.db.transaction(async (tx) => {
      await tx.raw("DELETE FROM mvdw_staff_attempt WHERE expires_at <= now()")
      const keys = [digest(`${operation}:source:${source}`)]
      if (identifier) keys.push(digest(`${operation}:identifier:${identifier}`))
      const limits = [30, 10]
      for (const [index, key] of keys.entries()) {
        const { rows } = await tx.raw(
          `INSERT INTO mvdw_staff_attempt (key, attempts, expires_at) VALUES (?, 1, now() + interval '15 minutes')
           ON CONFLICT (key) DO UPDATE SET attempts = least(mvdw_staff_attempt.attempts + 1, 31)
           RETURNING attempts`,
          [key],
        )
        if (rows[0].attempts > limits[index]) return false
      }
      return true
    })
    if (!allowed) throw new StaffAccessError(429)
  }

  private async account(tx: Sql, identifier: string) {
    const [identity] = await this.auth.listProviderIdentities({ entity_id: identifier, provider: STAFF_PASSWORD_PROVIDER })
    if (!identity?.auth_identity_id) throw new StaffAccessError()
    const { rows } = await tx.raw("SELECT * FROM mvdw_staff_account WHERE auth_identity_id = ? FOR UPDATE", [identity.auth_identity_id])
    const account: Staff | undefined = rows[0]
    if (!account || account.role !== "store_admin") throw new StaffAccessError()
    return { account, identity }
  }

  private async revoke(tx: Sql, accountId: string) {
    await tx.raw("DELETE FROM mvdw_staff_session WHERE staff_id = ?", [accountId])
  }

  private async replaceCode(tx: Sql, accountId: string, code: string) {
    await tx.raw(
      `INSERT INTO mvdw_staff_code (staff_id, code_hash, expires_at) VALUES (?, ?, now() + interval '30 minutes')
       ON CONFLICT (staff_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at`,
      [accountId, digest(code)],
    )
  }

  async issueCode(input: unknown) {
    const identifier = normalizeStaffIdentifier(input)
    if (!identifier) throw new StaffAccessError(400)
    const code = secret()
    await this.db.transaction(async (tx) => {
      const { account } = await this.account(tx, identifier)
      if (account.status === "revoked" || account.status === "suspended") throw new StaffAccessError()
      await tx.raw("UPDATE mvdw_staff_account SET status = 'pending' WHERE id = ?", [account.id])
      await this.revoke(tx, account.id)
      await this.replaceCode(tx, account.id, code)
    })
    return code
  }

  async activate(input: unknown, code: unknown, password: unknown) {
    const identifier = normalizeStaffIdentifier(input)
    if (!identifier || !isToken(code) || !validNewPassword(password)) throw new StaffAccessError(400)
    await this.db.transaction(async (tx) => {
      const { account, identity } = await this.account(tx, identifier)
      if (account.status !== "pending") throw new StaffAccessError()
      const consumed = await tx.raw(
        "DELETE FROM mvdw_staff_code WHERE staff_id = ? AND code_hash = ? AND expires_at > clock_timestamp()",
        [account.id, digest(code)],
      )
      if (consumed.rowCount !== 1) throw new StaffAccessError()
      // The account remains closed if Medusa Auth succeeds but our transaction fails.
      await this.auth.updateProviderIdentities({
        id: identity.id,
        provider_metadata: { ...identity.provider_metadata, password: await hashStaffPassword(password) },
      })
      await tx.raw("UPDATE mvdw_staff_account SET status = 'active' WHERE id = ?", [account.id])
    })
  }

  async setStatus(input: unknown, status: "pending" | "suspended" | "revoked") {
    const identifier = normalizeStaffIdentifier(input)
    if (!identifier) throw new StaffAccessError(400)
    await this.db.transaction(async (tx) => {
      const { account } = await this.account(tx, identifier)
      if (account.status === "revoked") throw new StaffAccessError()
      if (status === "pending" && account.status !== "suspended") throw new StaffAccessError()
      await tx.raw("UPDATE mvdw_staff_account SET status = ? WHERE id = ?", [status, account.id])
      await tx.raw("DELETE FROM mvdw_staff_code WHERE staff_id = ?", [account.id])
      await this.revoke(tx, account.id)
    })
  }

  private async verify(account: Staff, identifier: string, password: string) {
    if (account.status !== "active") throw new StaffAccessError()
    const result = await this.auth.authenticate(STAFF_PASSWORD_PROVIDER, { body: { identifier, password } })
    if (!result.success || result.authIdentity?.id !== account.auth_identity_id
      || result.authIdentity.app_metadata?.staff_id !== account.id) throw new StaffAccessError()
  }

  async login(input: unknown, password: unknown) {
    const identifier = normalizeStaffIdentifier(input)
    if (!identifier || typeof password !== "string") throw new StaffAccessError()
    return this.db.transaction(async (tx) => {
      const { account } = await this.account(tx, identifier)
      await this.verify(account, identifier, password)
      const token = secret()
      await tx.raw("DELETE FROM mvdw_staff_session WHERE staff_id = ? AND idle_expires_at <= now()", [account.id])
      await tx.raw(
        `INSERT INTO mvdw_staff_session (token_hash, staff_id, idle_expires_at, expires_at)
         VALUES (?, ?, now() + interval '60 minutes', now() + interval '12 hours')`,
        [digest(token), account.id],
      )
      return token
    })
  }

  private async session(tx: Sql, token: unknown) {
    if (!isToken(token)) throw new StaffAccessError()
    // Lock the account first, in the same order as activation and revocation.
    const { rows } = await tx.raw(
      `SELECT a.* FROM mvdw_staff_account a JOIN mvdw_staff_session s ON s.staff_id = a.id
       WHERE s.token_hash = ? AND a.status = 'active' AND a.role = 'store_admin' FOR UPDATE OF a`,
      [digest(token)],
    )
    const account: Staff | undefined = rows[0]
    if (!account) throw new StaffAccessError()
    const active = await tx.raw(
      `UPDATE mvdw_staff_session SET idle_expires_at = least(expires_at, clock_timestamp() + interval '60 minutes')
       WHERE token_hash = ? AND idle_expires_at > clock_timestamp() AND expires_at > clock_timestamp()`,
      [digest(token)],
    )
    if (active.rowCount !== 1) throw new StaffAccessError()
    return account
  }

  async profile(token: unknown) {
    return this.db.transaction(async (tx) => {
      const account = await this.session(tx, token)
      const { rows } = await tx.raw("SELECT name, address, about, phone, email FROM mvdw_company WHERE id = ?", [account.company_id])
      return { fullName: account.full_name, company: rows[0] }
    })
  }

  async catalogueCompany(token: unknown) {
    return this.db.transaction(async (tx) => (await this.session(tx, token)).company_id)
  }

  async logout(token: unknown) {
    if (isToken(token)) await this.db.raw("DELETE FROM mvdw_staff_session WHERE token_hash = ?", [digest(token)])
  }

  async changePassword(token: unknown, current: unknown, next: unknown) {
    if (typeof current !== "string" || !validNewPassword(next)) throw new StaffAccessError(400)
    const code = secret()
    const identifier = await this.db.transaction(async (tx) => {
      const account = await this.session(tx, token)
      const [identity] = await this.auth.listProviderIdentities({
        provider: STAFF_PASSWORD_PROVIDER, auth_identity_id: account.auth_identity_id,
      })
      if (!identity) throw new StaffAccessError()
      await this.verify(account, identity.entity_id, current)
      await tx.raw("UPDATE mvdw_staff_account SET status = 'pending' WHERE id = ?", [account.id])
      await this.revoke(tx, account.id)
      await this.replaceCode(tx, account.id, code)
      return identity.entity_id
    })
    await this.activate(identifier, code, next)
  }
}

function validNewPassword(value: unknown): value is string {
  return typeof value === "string" && Array.from(value).length >= 12 && Buffer.byteLength(value) <= 1024
}
