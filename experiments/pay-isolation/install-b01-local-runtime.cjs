"use strict";

const assert = require("node:assert/strict");
const { Client } = require("pg");
const { MikroORM } = require("@medusajs/framework/mikro-orm/postgresql");
const { Migrator } = require("@medusajs/framework/mikro-orm/migrations");
const ts = require("typescript");

const names = ["Migration20261205160000", "Migration20261205161000"];
const rights = {
  mvdw_company: { table: ["SELECT", "INSERT"], update: ["singleton"] },
  mvdw_staff_account: { table: ["SELECT", "INSERT"], update: ["status"] },
  mvdw_staff_code: { table: ["SELECT", "INSERT", "DELETE"], update: ["code_hash", "expires_at"] },
  mvdw_staff_session: { table: ["SELECT", "INSERT", "DELETE"], update: ["idle_expires_at"] },
  mvdw_staff_attempt: { table: ["SELECT", "INSERT", "DELETE"], update: ["attempts"] },
};
const tables = Object.keys(rights);
const qualifiedTables = tables.map((table) => `public.${table}`);
const roleOptions = "-c role=mvdw_capture_owner -c statement_timeout=15000 -c lock_timeout=3000 -c search_path=public";
const identitySql = "SELECT current_database() db, session_user login, current_user role";

function migrationClasses(sources) {
  assert.deepEqual(Object.keys(sources), names);
  return names.map((name) => {
    const compiled = ts.transpileModule(sources[name], {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
    }).outputText;
    const exports = {};
    Function("require", "exports", compiled)(require, exports);
    assert.deepEqual(Object.keys(exports), [name]);
    return exports[name];
  });
}

async function historicalState(client, app) {
  const { rows } = await app.query(`
    SELECT (SELECT jsonb_agg(name ORDER BY name) FROM public.mikro_orm_migrations) AS native,
           (SELECT jsonb_agg(to_jsonb(s) ORDER BY to_jsonb(s)) FROM public.script_migrations s) AS scripts
  `);
  const { rows: capture } = await client.query("SELECT name FROM capture_migrations.history ORDER BY name");
  return { ...rows[0], capture };
}

async function install({ password, sources, inspect }) {
  assert.match(password, /^[0-9a-f]{64}$/);
  const active = new URL(process.env.DATABASE_URL);
  assert.equal(active.protocol, "postgresql:");
  assert.equal(active.hostname, "postgres");
  assert.equal(active.pathname, "/medusa");
  assert.equal(active.username, "mvdw_capture_app");
  assert.ok(active.port === "" || active.port === "5432");
  const target = new URL("postgresql://postgres:5432/medusa");
  target.username = "mvdw_capture_migrator";
  target.password = password;
  const connectionString = target.toString();
  const client = new Client({ connectionString, options: roleOptions, connectionTimeoutMillis: 5000 });
  const app = new Client({ connectionString: active.toString(), connectionTimeoutMillis: 5000 });
  let orm;
  let phase = "identity";
  try {
    await client.connect();
    assert.deepEqual((await client.query(identitySql)).rows[0],
      { db: "medusa", login: "mvdw_capture_migrator", role: "mvdw_capture_owner" });
    await app.connect();
    assert.deepEqual((await app.query(identitySql)).rows[0],
      { db: "medusa", login: "mvdw_capture_app", role: "mvdw_capture_app" });
    phase = "historical-inventory";
    const historyBefore = await historicalState(client, app);
    const inventory = (await client.query(
      "SELECT count(*)::int AS present FROM unnest($1::text[]) name WHERE to_regclass(name) IS NOT NULL", [qualifiedTables],
    )).rows[0].present;
    const registry = (await client.query("SELECT to_regclass('capture_migrations.b01_history') IS NOT NULL AS present")).rows[0].present;
    assert.equal(inventory, registry ? tables.length : 0);
    if (inspect) {
      const applied = registry ? (await client.query(
        "SELECT name FROM capture_migrations.b01_history ORDER BY id",
      )).rows.map(({ name }) => name) : [];
      assert.deepEqual(applied, registry ? names : []);
      if (registry) {
        await app.query("BEGIN READ ONLY");
        for (const table of qualifiedTables) await app.query(`SELECT 1 FROM ${table} LIMIT 0`);
        await app.query("ROLLBACK");
      }
      console.log(`B01_MIGRATION_STATE=${applied.length === 2 ? "APPLIED" : "PENDING"} TABLES=${inventory}`);
      return;
    }

    phase = "explicit-migrations";
    orm = await MikroORM.init({
      clientUrl: connectionString,
      driverOptions: { connection: { options: roleOptions } },
      discovery: { warnWhenNoEntities: false },
      entities: [],
      extensions: [Migrator],
      migrations: {
        migrationsList: migrationClasses(sources),
        tableName: "capture_migrations.b01_history",
        snapshot: false, transactional: true, allOrNothing: true, disableForeignKeys: false,
      },
      debug: false,
      logger: () => {},
    });
    const migrator = orm.getMigrator();
    const pending = (await migrator.getPendingMigrations()).map(({ name }) => name);
    assert.deepEqual(pending, registry ? [] : names);
    if (!registry) await migrator.up({ migrations: names });
    assert.deepEqual((await migrator.getExecutedMigrations()).map(({ name }) => name), names);
    console.log("B01_EXPLICIT_MIGRATIONS=SUCCESS");

    phase = "scoped-application-grants";
    await client.query("BEGIN");
    try {
      for (const [table, { table: privileges, update }] of Object.entries(rights)) {
        await client.query(`GRANT ${privileges.join(", ")} ON public.${table} TO mvdw_capture_app`);
        await client.query(`GRANT UPDATE (${update.join(", ")}) ON public.${table} TO mvdw_capture_app`);
        const { rows } = await client.query(`
          SELECT pg_get_userbyid(c.relowner) AS owner,
                 has_table_privilege('mvdw_capture_app', c.oid, 'TRUNCATE') AS can_truncate,
                 has_table_privilege('mvdw_capture_app', c.oid, 'UPDATE') AS table_update
          FROM pg_class c WHERE c.oid = $1::regclass
        `, [`public.${table}`]);
        assert.deepEqual(rows[0], { owner: "mvdw_capture_owner", can_truncate: false, table_update: false });
        for (const privilege of ["SELECT", "INSERT", "DELETE", "REFERENCES", "TRIGGER"]) {
          const check = await client.query("SELECT has_table_privilege('mvdw_capture_app', $1, $2) AS allowed",
            [`public.${table}`, privilege]);
          assert.equal(check.rows[0].allowed, privileges.includes(privilege));
        }
        const columns = await client.query(`
          SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped
          AND has_column_privilege('mvdw_capture_app', attrelid, attnum, 'UPDATE') ORDER BY attname
        `, [`public.${table}`]);
        assert.deepEqual(columns.rows.map(({ attname }) => attname), [...update].sort());
      }
      assert.deepEqual(await historicalState(client, app), historyBefore);
      assert.equal((await client.query(`
        SELECT pg_has_role('mvdw_capture_app','mvdw_capture_owner','MEMBER')
          OR pg_has_role('mvdw_capture_app','mvdw_capture_migrator','MEMBER')
          OR has_table_privilege('mvdw_capture_app','capture_migrations.b01_history','INSERT') AS elevated
      `)).rows[0].elevated, false);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    console.log("B01_SCOPED_GRANTS_AND_HISTORIES=SUCCESS");
  } catch (error) {
    const code = error?.code;
    console.error(`B01_INSTALL=FAILED phase=${phase} code=${typeof code === "string" && /^[A-Z0-9_]{2,30}$/.test(code) ? code : "UNKNOWN"}`);
    process.exitCode = 1;
  } finally {
    await orm?.close(true);
    await app.end();
    await client.end();
  }
}

module.exports = { install };
