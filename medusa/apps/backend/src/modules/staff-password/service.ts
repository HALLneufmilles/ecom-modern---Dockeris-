import { createRequire } from "node:module"
import type { AuthenticationInput, AuthenticationResponse, AuthIdentityProviderService } from "@medusajs/framework/types"
import { AbstractAuthModuleProvider, MedusaError } from "@medusajs/framework/utils"
import { discoveryPath } from "@medusajs/medusa/auth-emailpass"

// Use the KDF locked by the installed Medusa emailpass package, including
// installations where npm places its dependencies under that package.
const { kdf, verify } = createRequire(discoveryPath)("scrypt-kdf") as typeof import("scrypt-kdf")

export const STAFF_PASSWORD_PROVIDER = "staff-password"
export const STAFF_ACTOR = "staff"

export function normalizeStaffIdentifier(value: unknown): string | undefined {
  if (typeof value !== "string") return
  const identifier = value.trim().toLowerCase()
  if (/^[a-z0-9][a-z0-9._-]{2,63}$/.test(identifier)) return identifier
}

export async function hashStaffPassword(password: string): Promise<string> {
  return (await kdf(password, { logN: 15, r: 8, p: 1 })).toString("base64")
}

export default class StaffPasswordService extends AbstractAuthModuleProvider {
  static identifier = STAFF_PASSWORD_PROVIDER
  static DISPLAY_NAME = "Authentification du personnel"

  async authenticate(input: AuthenticationInput, identities: AuthIdentityProviderService): Promise<AuthenticationResponse> {
    const identifier = normalizeStaffIdentifier(input.body?.identifier)
    const password: unknown = input.body?.password
    const denied = { success: false, error: "Invalid credentials" }
    if (!identifier || typeof password !== "string" || !password || Buffer.byteLength(password) > 1024) return denied

    let identity: Awaited<ReturnType<AuthIdentityProviderService["retrieve"]>>
    try {
      identity = await identities.retrieve({ entity_id: identifier })
    } catch (error) {
      if ((error as MedusaError).type === MedusaError.Types.NOT_FOUND) return denied
      throw error
    }

    const staffId = identity.app_metadata?.staff_id
    const providerIdentity = identity.provider_identities?.find((entry) => entry.provider === STAFF_PASSWORD_PROVIDER)
    const hash = providerIdentity?.provider_metadata?.password
    if (typeof staffId !== "string" || !staffId || typeof hash !== "string") return denied
    if (!(await verify(Buffer.from(hash, "base64"), password))) return denied

    return {
      success: true,
      authIdentity: {
        ...identity,
        provider_identities: identity.provider_identities?.map((entry) => ({
          ...entry,
          provider_metadata: undefined,
        })),
      },
    }
  }
}
