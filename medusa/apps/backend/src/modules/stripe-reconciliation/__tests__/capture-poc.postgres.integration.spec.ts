import { readFileSync } from "fs"
import { join } from "path"
import { knex, type Knex } from "@medusajs/framework/mikro-orm/knex"
import { disposablePostgresConfig } from "./postgres-test-guard"

jest.setTimeout(30000)
const config = disposablePostgresConfig() // before any connection
let admin: Knex
let db: Knex
let owns = false
const rows = async (sql: string, bindings: unknown[] = []) => (await db.raw(sql, bindings)).rows
async function assertTarget() {
  const result = await db.raw("SELECT current_database() AS name")
  if (!owns || result.rows[0].name !== config.database || !/^mvdw_recon_it_[a-f0-9]{8}$/.test(result.rows[0].name)) throw new Error("Refusing non-owned database")
}
beforeAll(async () => {
  admin = knex({ client: "pg", connection: { ...config, database: "postgres" }, pool: { min: 0, max: 1 } })
  await admin.raw(`CREATE DATABASE "${config.database}"`)
  owns = true
  db = knex({ client: "pg", connection: config, pool: { min: 0, max: 8 } })
  await assertTarget()
  await db.raw(readFileSync(join(__dirname, "capture-poc.sql"), "utf8"))
})
beforeEach(async () => {
  await assertTarget()
  await db.raw('TRUNCATE payment_session, payment_collection, cart, "order", cart_payment_collection, order_cart, order_payment_collection, capture_journal RESTART IDENTITY')
})
afterAll(async () => {
  try {
    if (owns && db) await assertTarget()
    await db?.destroy()
    if (owns) await admin.raw(`DROP DATABASE "${config.database}"`)
  } finally { await admin?.destroy() }
})

test("source and journal commit and roll back atomically", async () => {
  await expect(db.transaction(async tx => {
    await tx.raw("INSERT INTO cart(id) VALUES ('rolled_back')")
    throw new Error("interrupt")
  })).rejects.toThrow("interrupt")
  expect(await rows("SELECT * FROM cart")).toHaveLength(0)
  expect(await rows("SELECT * FROM capture_journal")).toHaveLength(0)
  await db.raw("INSERT INTO cart(id) VALUES ('committed')")
  expect(await rows("SELECT * FROM capture_journal WHERE new_values->>'id' = 'committed'")).toHaveLength(1)
})

test("create, update, soft delete, restore and physical delete retain technical values", async () => {
  await db.raw("INSERT INTO payment_collection VALUES ('pc', 'pending', NULL)")
  await db.raw("UPDATE payment_collection SET status = 'authorized', deleted_at = now() WHERE id = 'pc'")
  await db.raw("UPDATE payment_collection SET deleted_at = NULL WHERE id = 'pc'")
  await db.raw("DELETE FROM payment_collection WHERE id = 'pc'")
  const j = await rows("SELECT * FROM capture_journal ORDER BY id")
  expect(j.map((x: any) => x.operation)).toEqual(["INSERT", "UPDATE", "UPDATE", "DELETE"])
  expect(j[1].old_values.status).toBe("pending")
  expect(j[1].new_values.status).toBe("authorized")
  expect(j[1].new_values.deleted_at).not.toBeNull()
  expect(j[2].new_values.deleted_at).toBeNull()
  expect(j[3].old_values.id).toBe("pc")
})

test("link update and deletion and modeled cascades are journaled", async () => {
  await db.raw(`INSERT INTO cart(id) VALUES ('c'), ('c2'); INSERT INTO "order"(id) VALUES ('o'); INSERT INTO payment_collection(id) VALUES ('pc'); INSERT INTO payment_session(id,payment_collection_id) VALUES ('s','pc'); INSERT INTO cart_payment_collection(id,cart_id,payment_collection_id) VALUES ('cp','c','pc'); INSERT INTO order_cart(id,order_id,cart_id) VALUES ('oc','o','c'); INSERT INTO order_payment_collection(id,order_id,payment_collection_id) VALUES ('op','o','pc')`)
  await db.raw("UPDATE order_cart SET cart_id = 'c2' WHERE id = 'oc'")
  await db.raw("DELETE FROM order_cart WHERE id = 'oc'")
  await db.raw("DELETE FROM payment_collection WHERE id = 'pc'")
  const j = await rows("SELECT entity, operation, old_values, new_values FROM capture_journal ORDER BY id")
  const update = j.find((x: any) => x.entity === "order_cart" && x.operation === "UPDATE")
  expect([update.old_values.cart_id, update.new_values.cart_id]).toEqual(["c", "c2"])
  for (const entity of ["order_cart", "payment_session", "cart_payment_collection", "order_payment_collection"]) expect(j.filter((x: any) => x.entity === entity && x.operation === "DELETE")).toHaveLength(1)
})

test("sequence allocation is not commit order", async () => {
  const late = await db.transaction()
  try {
    await late.raw("INSERT INTO cart(id) VALUES ('late')")
    await db.raw("INSERT INTO cart(id) VALUES ('early')")
    const early = (await rows("SELECT id FROM capture_journal WHERE new_values->>'id'='early'"))[0].id
    await late.commit()
    const delayed = (await rows("SELECT id FROM capture_journal WHERE new_values->>'id'='late'"))[0].id
    expect(BigInt(delayed)).toBeLessThan(BigInt(early))
    expect(await rows("SELECT id FROM capture_journal WHERE id > ?", [early])).toHaveLength(0)
  } finally { if (!late.isCompleted()) await late.rollback() }
})

test("transactional acknowledgement and unique event replay survive interruption", async () => {
  await db.raw("CREATE TABLE IF NOT EXISTS replay_seen_poc (event_id bigint PRIMARY KEY)")
  await db.raw("TRUNCATE replay_seen_poc")
  await db.raw("INSERT INTO cart(id) VALUES ('replay')")
  const event = (await rows("SELECT id FROM capture_journal"))[0].id
  await expect(db.transaction(async tx => { await tx.raw("INSERT INTO replay_seen_poc VALUES (?)", [event]); throw new Error("interrupt") })).rejects.toThrow()
  expect(await rows("SELECT * FROM replay_seen_poc")).toHaveLength(0)
  await db.raw("INSERT INTO replay_seen_poc VALUES (?) ON CONFLICT DO NOTHING", [event])
  await db.raw("INSERT INTO replay_seen_poc VALUES (?) ON CONFLICT DO NOTHING", [event])
  expect(await rows("SELECT * FROM replay_seen_poc")).toHaveLength(1)
})

test("repeatable snapshot excludes concurrent creation/deletion while journal retains both", async () => {
  await db.raw("INSERT INTO cart(id) VALUES ('overlap')")
  const snapshot = await db.transaction({ isolationLevel: "repeatable read" })
  try {
    expect((await snapshot.raw("SELECT * FROM cart")).rows.map((x: any) => x.id)).toEqual(["overlap"])
    await db.raw("INSERT INTO cart(id) VALUES ('ephemeral')")
    expect((await snapshot.raw("SELECT * FROM cart")).rows.map((x: any) => x.id)).toEqual(["overlap"])
    await db.raw("DELETE FROM cart WHERE id = 'ephemeral'")
    expect((await snapshot.raw("SELECT * FROM cart")).rows.map((x: any) => x.id)).toEqual(["overlap"])
    await snapshot.commit()
    expect(await rows("SELECT * FROM capture_journal WHERE new_values->>'id'='overlap'")).toHaveLength(1)
    expect((await rows("SELECT operation FROM capture_journal WHERE COALESCE(new_values->>'id',old_values->>'id')='ephemeral' ORDER BY id")).map((x: any) => x.operation)).toEqual(["INSERT", "DELETE"])
  } finally { if (!snapshot.isCompleted()) await snapshot.rollback() }
})

test("truncate does not fire row delete triggers", async () => {
  await db.raw("INSERT INTO cart(id) VALUES ('truncate')")
  await db.raw("TRUNCATE cart CASCADE")
  expect(await rows("SELECT * FROM capture_journal WHERE operation='DELETE'")).toHaveLength(0)
})

test("unattributed and non-Stripe Medusa references remain in the technical journal", async () => {
  await db.raw("INSERT INTO payment_collection(id) VALUES ('unattributed')")
  await db.raw("INSERT INTO payment_session(id,payment_collection_id,provider_id) VALUES ('other','unattributed','manual'), ('unknown','unattributed',NULL)")
  const j = await rows("SELECT new_values FROM capture_journal WHERE entity='payment_session' ORDER BY id")
  expect(j.map((x: any) => x.new_values.provider_id)).toEqual(["manual", null])
  expect(j.map((x: any) => x.new_values.payment_collection_id)).toEqual(["unattributed", "unattributed"])
})
