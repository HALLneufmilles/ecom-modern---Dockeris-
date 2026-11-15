'use strict';
const { Migration } = require('@medusajs/framework/mikro-orm/migrations');
class Migration20261104000000 extends Migration {
  async up() {
    this.addSql('create table "r649_migration_probe" ("id" integer primary key, "marker" text not null);');
    this.addSql("insert into \"r649_migration_probe\" values (1, 'medusa-native-r649');");
  }
  async down() {
    // No CASCADE, IF EXISTS, business reference or data outside this probe.
    this.addSql('drop table "r649_migration_probe";');
  }
}
module.exports = { Migration20261104000000 };
