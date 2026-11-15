"use strict"
const { Migration } = require("@medusajs/framework/mikro-orm/migrations")
const { readFileSync } = require("node:fs")
const { join } = require("node:path")
class Migration20261108000000 extends Migration {
  async up() {
    if (!this.ctx) throw Error("Refund recovery installation requires a transaction")
    this.addSql(readFileSync(join(__dirname, "refund-recovery.sql"), "utf8"))
  }
}
module.exports = { Migration20261108000000 }
