"use strict"
const { Migration } = require("@medusajs/framework/mikro-orm/migrations")
const { readFileSync } = require("node:fs")
const { join } = require("node:path")

// Explicit installation only. Keep this migration outside automatic discovery.
class Migration20261110000000 extends Migration {
  async up() {
    if (!this.ctx) throw Error("Stripe refund evidence installation requires a transaction")
    this.addSql(readFileSync(join(__dirname, "stripe-refund-evidence.sql"), "utf8"))
  }
  down() {
    throw Error("Stripe refund evidence cannot be reverted automatically")
  }
}
module.exports = { Migration20261110000000 }
