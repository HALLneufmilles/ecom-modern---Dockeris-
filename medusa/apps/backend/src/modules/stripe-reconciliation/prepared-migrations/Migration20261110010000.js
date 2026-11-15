"use strict"
const { Migration } = require("@medusajs/framework/mikro-orm/migrations")
const { readFileSync } = require("node:fs")
const { join } = require("node:path")
class Migration20261110010000 extends Migration {
  async up() {
    if (!this.ctx) throw Error("Checkout receipt installation requires a transaction")
    this.addSql(readFileSync(join(__dirname, "checkout-receipt.sql"), "utf8"))
  }
  down() { throw Error("Checkout receipts cannot be reverted automatically") }
}
module.exports={Migration20261110010000}
