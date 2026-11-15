"use strict"

const { Migration } = require("@medusajs/framework/mikro-orm/migrations")
const { createHash } = require("node:crypto")
const { readFileSync } = require("node:fs")
const { join } = require("node:path")

// Registered explicitly by the isolated migrator. Keep the adjacent SQL asset
// and its digest together when packaging this migration.
class Migration20261107000000 extends Migration {
  async up() {
    if (!this.ctx) throw Error("Capture installation requires a migration transaction")
    const sql = readFileSync(join(__dirname, "capture-r63.sql"))
    if (createHash("sha256").update(sql).digest("hex") !== "40f8a30f262653a8174f8156226fbc7f23e2e79e93285813f30a38720b2307a1") {
      throw Error("Capture SQL integrity check failed")
    }
    this.addSql(`DO $$ BEGIN
      IF session_user = current_user OR NOT EXISTS (
        SELECT FROM pg_catalog.pg_roles WHERE rolname = current_user
        AND NOT rolcanlogin AND NOT rolsuper AND NOT rolcreaterole AND NOT rolbypassrls
      ) THEN RAISE EXCEPTION 'Capture installation requires a separate migration owner'; END IF;
    END $$;`)
    this.addSql(sql.toString("utf8"))
  }
}

module.exports = { Migration20261107000000 }
