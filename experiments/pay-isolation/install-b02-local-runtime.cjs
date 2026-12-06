"use strict";

const assert = require("node:assert/strict");
const { Client } = require("pg");
const { generateEntityId, simpleHash } = require("@medusajs/framework/utils");

const table = "mvdw_company_product";
const hash = simpleHash(table);
const identity = "SELECT current_database() db, session_user login, current_user role";
const limits = "-c statement_timeout=15000 -c lock_timeout=3000 -c search_path=public";

async function history(app, owner) {
  const native = await app.query(`
    SELECT (SELECT jsonb_agg(name ORDER BY name) FROM public.mikro_orm_migrations) AS native,
           (SELECT jsonb_agg(to_jsonb(s) ORDER BY to_jsonb(s)) FROM public.script_migrations s) AS scripts
  `);
  const capture = await owner.query("SELECT name FROM capture_migrations.history ORDER BY name");
  const staff = await owner.query("SELECT name FROM capture_migrations.b01_history ORDER BY id");
  return { native: native.rows, capture: capture.rows, staff: staff.rows };
}

async function install({ password, handles, indexSql, inspect }) {
  assert.match(password, /^[a-f0-9]{64}$/);
  assert.equal(handles.length, 30);
  assert.equal(new Set(handles).size, 30);
  assert.ok(handles.every((handle) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(handle)
    && !["t-shirt", "shorts", "sweatshirt", "sweatpants"].includes(handle)));
  const active = new URL(process.env.DATABASE_URL);
  assert.match(active.href, /^postgresql:\/\/mvdw_capture_app:[a-f0-9]{64}@postgres(?::5432)?\/medusa$/);
  const target = new URL(active);
  target.username = "mvdw_capture_migrator";
  target.password = password;
  const app = new Client({ connectionString: active.href, options: limits, connectionTimeoutMillis: 5000 });
  const owner = new Client({ connectionString: target.href, options: "-c role=mvdw_capture_owner " + limits, connectionTimeoutMillis: 5000 });
  let phase = "identity";
  try {
    await owner.connect();
    await app.connect();
    assert.deepEqual((await owner.query(identity)).rows[0],
      { db: "medusa", login: "mvdw_capture_migrator", role: "mvdw_capture_owner" });
    assert.deepEqual((await app.query(identity)).rows[0],
      { db: "medusa", login: "mvdw_capture_app", role: "mvdw_capture_app" });
    const before = await history(app, owner);
    assert.equal(before.staff.length, 2);
    await owner.query(inspect ? "BEGIN READ ONLY" : "BEGIN");
    try {
      phase = "catalogue-preflight";
      if (!inspect) {
        await owner.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["db-link-migration:" + table]);
      }
      const { rows: companies } = await owner.query("SELECT id FROM public.mvdw_company");
      assert.equal(companies.length, 1);
      const companyId = companies[0].id;
      const { rows: products } = await app.query(
        "SELECT id, handle FROM public.product WHERE deleted_at IS NULL AND handle = ANY($1::text[])",
        [handles],
      );
      assert.equal(products.length, 30);
      assert.equal(new Set(products.map(({ handle }) => handle)).size, 30);
      const ids = products.map(({ id }) => id);
      const present = (await owner.query("SELECT to_regclass('public.mvdw_company_product') IS NOT NULL AS present")).rows[0].present;
      if (inspect) {
        console.log(`B02_PREFLIGHT=SUCCESS TARGETS=${ids.length} LINK_TABLE=${present ? "PRESENT" : "PENDING"}`);
        return;
      }
      phase = "scoped-link";
      if (!present) {
        // Same columns and keys as the Medusa 2.19 Module Link entity.
        await owner.query(`
          CREATE TABLE public.mvdw_company_product (
            id varchar(255) NOT NULL,
            company_id varchar(255) NOT NULL,
            product_id varchar(255) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
            deleted_at timestamptz,
            PRIMARY KEY (company_id, product_id)
          );
          CREATE INDEX "IDX_id_${hash}" ON public.mvdw_company_product (id);
          CREATE INDEX "IDX_company_id_${hash}" ON public.mvdw_company_product (company_id) WHERE deleted_at IS NULL;
          CREATE INDEX "IDX_product_id_${hash}" ON public.mvdw_company_product (product_id) WHERE deleted_at IS NULL;
          CREATE INDEX "IDX_deleted_at_${hash}" ON public.mvdw_company_product (deleted_at);
        `);
      }
      const { rows: [linkTable] } = await owner.query("SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = $1", [table]);
      assert.equal(linkTable.tableowner, "mvdw_capture_owner");
      await owner.query(indexSql);
      const { rows: existing } = await owner.query(
        "SELECT company_id, product_id FROM public.mvdw_company_product WHERE product_id = ANY($1::text[])",
        [ids],
      );
      assert.ok(existing.every(({ company_id }) => company_id === companyId));
      const missing = ids.filter((id) => !existing.some(({ product_id }) => product_id === id));
      if (missing.length) {
        await owner.query(`
          INSERT INTO public.mvdw_company_product (id, company_id, product_id)
          SELECT link_id, $1, product_id FROM unnest($2::text[], $3::text[]) AS links(link_id, product_id)
        `, [companyId, missing.map(() => generateEntityId(undefined, "link")), missing]);
      }
      const { rows: [result] } = await owner.query(`
        SELECT count(*)::int AS linked FROM public.mvdw_company_product
        WHERE company_id = $1 AND product_id = ANY($2::text[]) AND deleted_at IS NULL
      `, [companyId, ids]);
      assert.equal(result.linked, 30);
      phase = "scoped-rights";
      await owner.query("GRANT SELECT ON public.mvdw_company_product TO mvdw_capture_app");
      for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER"]) {
        const { rows: [right] } = await owner.query("SELECT has_table_privilege('mvdw_capture_app', $1, $2) AS allowed",
          ["public.mvdw_company_product", privilege]);
        assert.equal(right.allowed, privilege === "SELECT");
      }
      const { rows: [elevation] } = await owner.query(`
        SELECT pg_has_role('mvdw_capture_app','mvdw_capture_owner','MEMBER')
          OR pg_has_role('mvdw_capture_app','mvdw_capture_migrator','MEMBER') AS elevated
      `);
      assert.equal(elevation.elevated, false);
      assert.deepEqual(await history(app, owner), before);
      await owner.query("COMMIT");
      phase = "runtime-read";
      const { rows: [read] } = await app.query(`
        SELECT count(*)::int AS linked FROM public.mvdw_company_product
        WHERE company_id = $1 AND product_id = ANY($2::text[]) AND deleted_at IS NULL
      `, [companyId, ids]);
      assert.equal(read.linked, 30);
      console.log(`B02_APPLIED=SUCCESS LINKED=${read.linked} INSERTED=${missing.length} APP_RIGHTS=SELECT`);
    } finally {
      await owner.query("ROLLBACK");
    }
  } catch (error) {
    const code = error?.code;
    console.error(`B02_INSTALL=FAILED phase=${phase} code=${typeof code === "string" && /^[A-Z0-9_]{2,30}$/.test(code) ? code : "UNKNOWN"}`);
    process.exitCode = 1;
  } finally {
    await app.end();
    await owner.end();
  }
}

module.exports = { install };
