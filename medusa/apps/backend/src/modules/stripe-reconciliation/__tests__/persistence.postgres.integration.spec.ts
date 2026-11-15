/// <reference types="jest" />

import { knex, type Knex } from "@medusajs/framework/mikro-orm/knex";
import { Migration20261102120000 } from "../../payment-tracking/migrations/Migration20261102120000";
import PaymentTrackingModuleService from "../../payment-tracking/service";
import { type SystemTransition, transitionFingerprint } from "../../payment-tracking/transitions";
import { Migration20261102160000 } from "../migrations/Migration20261102160000";
import { ReconciliationPersistence, type Connection } from "../persistence";
import { type Page, type Recheck, type ScanScope, type Intent } from "../persistence-contract";
import { disposablePostgresConfig } from "./postgres-test-guard";
import { ReconciliationOrchestrator, type Dependencies, type ScanRequest } from "../orchestrate";
import { fingerprint } from "../persistence-contract";
import type { Reading, OrderLink } from "../medusa-reader";
import type { Session, Read, Charge } from "../stripe-reader";

// Targeted real PostgreSQL/Knex tests. Same SQL transaction primitives as the
// payment-tracking runner, with stricter disposable-target guards. No Medusa
// application, HTTP server, Stripe client, job, Customer, payment or Order.
jest.setTimeout(30_000);
const config = disposablePostgresConfig(); // must pass BEFORE even constructing Knex
let admin: Knex | undefined;
let db: Knex | undefined;
let ownsDatabase = false;
let store: ReconciliationPersistence;
const scope = {
  stripe_account_id: "acct_fixture",
  stripe_environment: "test" as const,
  stripe_checkout_session_id: "cs_test_fixture"
};
const scan: ScanScope = {
  stripe_account_id: scope.stripe_account_id,
  stripe_environment: scope.stripe_environment,
  direction: "stripe_to_medusa"
};
const window = { createdGte: new Date("2026-10-01T00:00:00Z"), createdLt: new Date("2026-10-02T00:00:00Z") };
const observed = new Date("2026-11-02T12:00:00.123Z");
const farFuture = new Date("2100-01-01T00:00:00Z");
const transition = (patch: Record<string, unknown> = {}): SystemTransition =>
  ({
    payment_case_id: "paycase_fixture",
    idempotency_key: "recon:fixture",
    observed_at: new Date(observed),
    action: "observe_payment",
    source: "stripe_api",
    payment_status: "succeeded",
    ...patch
  }) as SystemTransition;
const intent = (patch: Record<string, unknown> = {}): Intent => ({
  scope: { ...scope },
  transition: transition(patch)
});
const recheck = (patch: Partial<Recheck> = {}): Recheck => ({
  scope: { ...scope },
  expectedRevision: 0,
  state: "pending",
  next_check_at: new Date(observed.getTime() + 60_000),
  attempts: 0,
  observed_at: new Date(observed),
  reason: "async_pending",
  first_verified_observed_at: null,
  first_verified_source: null,
  verified_success_at: null,
  success_event_id: null,
  ...patch
});
const page = (patch: Partial<Page> = {}): Page => ({
  scope: { ...scan },
  ...window,
  pageKey: "page:first",
  expectedRevision: 0,
  expectedCursor: null,
  nextCursor: "cs_next",
  complete: false,
  rechecks: [recheck()],
  intents: [intent()],
  ...patch
});
const sql = () => db!;
const rows = async (
  table:
    | "reconciliation_checkpoint"
    | "reconciliation_page"
    | "reconciliation_recheck"
    | "reconciliation_intent"
    | "payment_case"
    | "payment_history_entry"
) => (await sql().raw(`SELECT * FROM ${table} ORDER BY id`)).rows;
const tracking = () => {
  // Exercise the unchanged public transition method against real PostgreSQL,
  // without booting Medusa or substituting a mock journal.
  const service = Object.create(PaymentTrackingModuleService.prototype) as PaymentTrackingModuleService;
  Object.defineProperty(service, "connection", { value: sql() });
  return service;
};
const insertReservedCase = () =>
  sql().raw(
    "INSERT INTO payment_case (id, stripe_account_id, stripe_environment, stripe_checkout_session_id) VALUES (?, ?, ?, ?)",
    ["paycase_fixture", scope.stripe_account_id, scope.stripe_environment, scope.stripe_checkout_session_id]
  );

async function assertTarget() {
  const result = await sql().raw("SELECT current_database() AS name");
  if (
    !ownsDatabase ||
    result.rows[0].name !== config.database ||
    !/^mvdw_recon_it_[a-f0-9]{8}$/.test(result.rows[0].name)
  )
    throw new Error("Refusing SQL cleanup outside the database created by this runner.");
}
async function applyMigration(MigrationClass: { prototype: { up(): Promise<void> } }) {
  const statements: string[] = [];
  const migration = Object.create(MigrationClass.prototype);
  Object.defineProperty(migration, "addSql", { value: (statement: string) => statements.push(statement) });
  await migration.up();
  await sql().transaction(async (tx) => {
    for (const statement of statements) await tx.raw(statement);
  });
}
beforeAll(async () => {
  admin = knex({ client: "pg", connection: { ...config, database: "postgres" }, pool: { min: 0, max: 1 } });
  // No IF NOT EXISTS: an existing DB is never adopted, reset or dropped.
  await admin.raw(`CREATE DATABASE "${config.database}"`);
  ownsDatabase = true;
  db = knex({ client: "pg", connection: config, pool: { min: 0, max: 8 } });
  await assertTarget();
  await applyMigration(Migration20261102120000);
  await applyMigration(Migration20261102160000);
  store = new ReconciliationPersistence(db as unknown as Connection);
});
beforeEach(async () => {
  await assertTarget();
  await sql().raw(
    "TRUNCATE reconciliation_intent, reconciliation_recheck, reconciliation_page, reconciliation_checkpoint, payment_history_entry, payment_case"
  );
});
afterAll(async () => {
  try {
    if (ownsDatabase && db) await assertTarget();
    await db?.destroy();
    db = undefined;
    // Literal validated name; no CASCADE, FORCE, arbitrary DB or volume cleanup.
    if (ownsDatabase) await admin!.raw(`DROP DATABASE "${config.database}"`);
  } finally {
    await admin?.destroy();
  }
});

// R5.1 shares the guarded lifecycle above. All readers are local doubles, but
// every persistence operation (including fault/replay probes) uses real Knex/PG.
describe("R5.1 orchestrator with durable R4 persistence", () => {
  const retryAt = new Date(observed.getTime() + 60_000);
  const later = new Date(retryAt.getTime() + 1);
  const read = <T>(entity: string, filters: Record<string, string>, data: T[]): Reading<T> =>
    ({ scope: { entity, filters, with_deleted: true }, rows: data, pages: 1, state: "complete", count: data.length });
  const ok = <T>(value: T) => ({ ok: true as const, value });
  const accountScope = (s: ScanScope) => ({ stripe_account_id: s.stripe_account_id, stripe_environment: s.stripe_environment });

  function fixture(account: ScanScope = scan, persistence = store) {
    const live = account.stripe_environment === "production";
    const refs = (n: string) => ({ project: "MVDW", environment: account.stripe_environment,
      cart: `cart_${n}`, collection: `paycol_${n}`, payment_session: `ps_${n}`, expected_total: "1200" });
    const suffix = (id: string) => id.slice(id.lastIndexOf("_") + 1);
    const session = (n = "1"): Session => ({ id: `cs_${n}`, created: window.createdGte.getTime() / 1000 + 1,
      livemode: live, status: "complete", payment_status: "paid", mode: "payment", amount: 1200,
      currency: "eur", payment_intent_id: `pi_${n}`, client_reference_id: `cart_${n}`, references: refs(n) });
    const stripe = {
      account: jest.fn(async () => ok(account.stripe_account_id)),
      listSessions: jest.fn(async (_start: number, _end: number, _limit: number, _after?: string) =>
        ok({ sessions: [session()], has_more: false, next: null as string | null })),
      session: jest.fn(async (id: string) => ok(session(suffix(id)))),
      intent: jest.fn(async (id: string) => ok({ id, livemode: live, status: "succeeded", amount: 1200,
        amount_received: 1200, currency: "eur", charge_id: `ch_${suffix(id)}`, references: refs(suffix(id)) })),
      charge: jest.fn(async (id: string): Promise<Read<Charge>> => ok({ id, livemode: live, status: "succeeded", paid: true,
        captured: true, amount: 1200, amount_captured: 1200, amount_refunded: 0, refunded: false,
        currency: "eur", payment_intent_id: `pi_${suffix(id)}` })),
    };
    const medusa = {
      paymentSessions: jest.fn(async ({ id }: { id?: string }) => {
        const n = suffix(id!);
        return read("payment_session", { id: id! }, [{ id: id!, amount: "12", currency: "eur",
          collection_id: `paycol_${n}`, provider_id: "pp_stripe-checkout_stripe-checkout", stripe_session_id: `cs_${n}`,
          stripe_intent_id: `pi_${n}`, data_cart_id: `cart_${n}`, data_collection_id: `paycol_${n}`,
          data_session_id: id!, references: refs(n) }]);
      }),
      collections: jest.fn(async (id: string) => read("payment_collection", { id }, [{ id, amount: "12", currency: "eur", references: refs(suffix(id)) }])),
      carts: jest.fn(async (id: string) => read("cart", { id }, [{ id, currency: "eur", completed: false, references: refs(suffix(id)) }])),
      cartCollections: jest.fn(async (id: string) => read("cart_payment_collection", { payment_collection_id: id }, [{ id: `cc_${suffix(id)}`, cart_id: `cart_${suffix(id)}`, collection_id: id }])),
      cartOrders: jest.fn(async (id: string): Promise<Reading<OrderLink>> => read("order_cart", { cart_id: id }, [])),
      collectionOrders: jest.fn(async (id: string): Promise<Reading<OrderLink>> => read("order_payment_collection", { payment_collection_id: id }, [])),
      orders: jest.fn(async (id: string) => read("order", { id }, [{ id, currency: "eur" }])),
    };
    const caseId = jest.fn(async (s: Parameters<Dependencies["caseId"]>[0]) => `paycase_${fingerprint(s)}`);
    const deps: Dependencies = { stripe, medusa, persistence, caseId };
    const request = (patch: Partial<ScanRequest> = {}): ScanRequest => ({ scope: account, ...window,
      observedAt: observed, retryAt, pageSize: 10, maxPages: 2, openRevision: null, ...patch });
    return { stripe, medusa, session, request, run: new ReconciliationOrchestrator(deps) };
  }

  afterEach(async () => {
    jest.restoreAllMocks();
    // An intention is allowed; applying it or creating business data is not.
    expect(await rows("payment_case")).toHaveLength(0);
    expect(await rows("payment_history_entry")).toHaveLength(0);
    expect((await rows("reconciliation_intent")).every(i => i.state === "pending" && i.applied_at === null && i.history_entry_id === null)).toBe(true);
  });

  it("commits two nonempty Stripe pages, results and successive durable cursors", async () => {
    const f = fixture();
    f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [f.session()], has_more: true, next: "cs_1" }))
      .mockImplementationOnce(async () => {
        expect(await store.checkpoint(scan)).toMatchObject({ revision: 1, cursor: "cs_1", page_status: "ready" });
        expect(await rows("reconciliation_recheck")).toHaveLength(1);
        expect(await rows("reconciliation_intent")).toHaveLength(1);
        return ok({ sessions: [f.session("2")], has_more: false, next: null });
      });
    expect(await f.run.scan(f.request())).toMatchObject({ state: "complete", pages: 2 });
    expect(f.stripe.listSessions.mock.calls).toEqual([
      [window.createdGte.getTime() / 1000, window.createdLt.getTime() / 1000, 10, undefined],
      [window.createdGte.getTime() / 1000, window.createdLt.getTime() / 1000, 10, "cs_1"],
    ]);
    expect(await store.checkpoint(scan)).toMatchObject({ revision: 2, cursor: null, page_status: "complete" });
    expect(await rows("reconciliation_page")).toHaveLength(2);
    expect(await rows("reconciliation_recheck")).toHaveLength(2);
    const pending = await store.pendingIntents(accountScope(scan), farFuture);
    expect(pending).toHaveLength(2);
    expect(pending.map(i => i.stripe_checkout_session_id).sort()).toEqual(["cs_1", "cs_2"]);
    expect(pending.every(i => i.transition.action === "observe_payment" && i.transition.observed_at.getTime() === observed.getTime())).toBe(true);
  });

  it("resumes after a lost commit response using a new orchestrator/store without duplication", async () => {
    const f = fixture();
    const commit = store.commitPage.bind(store);
    let committed!: Page;
    jest.spyOn(store, "commitPage").mockImplementationOnce(async p => {
      committed = p;
      await commit(p);
      throw new Error("simulated_ack_lost");
    });
    f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [f.session()], has_more: true, next: "cs_1" }));
    await expect(f.run.scan(f.request())).rejects.toThrow("simulated_ack_lost");
    const original = await rows("reconciliation_intent");
    const restarted = new ReconciliationPersistence(sql() as unknown as Connection);
    const next = fixture(scan, restarted);
    next.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [next.session("2")], has_more: false, next: null }));
    expect(await next.run.scan(next.request({ openRevision: undefined }))).toMatchObject({ state: "complete", pages: 1 });
    expect(next.stripe.listSessions.mock.calls[0][3]).toBe("cs_1");
    expect(await next.run.scan(next.request({ openRevision: undefined }))).toMatchObject({ state: "complete", pages: 0 });
    expect(next.stripe.listSessions).toHaveBeenCalledTimes(1);
    expect((await restarted.commitPage(committed)).replayed).toBe(true);
    expect(await rows("reconciliation_intent")).toEqual(expect.arrayContaining(original));
    expect(await rows("reconciliation_intent")).toHaveLength(2);
    expect(await rows("reconciliation_recheck")).toHaveLength(2);
    expect(await rows("reconciliation_page")).toHaveLength(2);
    await expect(restarted.commitPage({ ...committed, nextCursor: "cs_contradiction" })).rejects.toMatchObject({ code: "CONTENT_CONFLICT" });
    expect(await restarted.checkpoint(scan)).toMatchObject({ revision: 2, page_status: "complete" });
  });

  it("rolls back a page on an actual SQL failure after preparing results and retries from its unchanged cursor", async () => {
    const f = fixture();
    f.stripe.listSessions.mockResolvedValue(ok({ sessions: [f.session(), f.session("2")], has_more: false, next: null }));
    await sql().raw("ALTER TABLE reconciliation_intent ADD CONSTRAINT test_r51_reject_intent CHECK (stripe_checkout_session_id <> 'cs_2')");
    try {
      await expect(f.run.scan(f.request())).rejects.toMatchObject({ code: "23514" });
      expect(await store.checkpoint(scan)).toMatchObject({ revision: 0, cursor: null, page_status: "ready" });
      for (const table of ["reconciliation_recheck", "reconciliation_intent", "reconciliation_page"] as const)
        expect(await rows(table)).toHaveLength(0);
    } finally {
      await sql().raw("ALTER TABLE reconciliation_intent DROP CONSTRAINT test_r51_reject_intent");
    }
    expect(await f.run.scan(f.request({ openRevision: undefined }))).toMatchObject({ state: "complete", pages: 1 });
    expect(f.stripe.listSessions.mock.calls.map(c => c[3])).toEqual([undefined, undefined]);
    expect(await rows("reconciliation_intent")).toHaveLength(2);
    expect(await rows("reconciliation_recheck")).toHaveLength(2);
    expect(await rows("reconciliation_page")).toHaveLength(1);
  });

  it("rechecks a due old asynchronous session outside the current window without moving either checkpoint", async () => {
    const f = fixture();
    f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [{ ...f.session(), payment_status: "unpaid", payment_intent_id: null }], has_more: false, next: null }));
    await f.run.scan(f.request());
    expect(await rows("reconciliation_intent")).toHaveLength(0);
    const currentWindow = { createdGte: window.createdLt, createdLt: new Date("2026-10-03T00:00:00Z") };
    await store.openWindow(scan, currentWindow, 1);
    const reverse: ScanScope = { ...scan, direction: "medusa_to_stripe" };
    await store.openWindow(reverse, currentWindow, null);
    const before = await rows("reconciliation_checkpoint");
    const commits = jest.spyOn(store, "commitRecheck");
    const observations = await f.run.recheckDue(scan, later, farFuture, 10);
    expect(observations).toHaveLength(1);
    expect(observations[0].correlation.status).toBe("verified_absent_order");
    expect(f.stripe.session).toHaveBeenCalledWith("cs_1");
    expect(f.stripe.listSessions).toHaveBeenCalledTimes(1);
    expect(await store.recheck({ ...scope, stripe_checkout_session_id: "cs_1" })).toMatchObject({
      revision: 2, attempts: 1, state: "verification_required", first_verified_observed_at: later,
      first_verified_source: "stripe_api", verified_success_at: null, success_event_id: null,
    });
    const [pending] = await store.pendingIntents(accountScope(scan), farFuture);
    expect(pending.transition.observed_at).toEqual(later);
    const [input, proposed] = commits.mock.calls[0];
    const durable = await store.recheck(input.scope);
    expect(await store.commitRecheck(input, proposed)).toEqual(durable);
    await expect(store.commitRecheck({ ...input, reason: "retry_required" }, proposed)).rejects.toMatchObject({ code: "PROGRESS_CONFLICT" });
    expect(await store.recheck(input.scope)).toEqual(durable);
    expect(await rows("reconciliation_intent")).toHaveLength(1);
    expect(await rows("reconciliation_checkpoint")).toEqual(before);
  });

  it("preserves generated intention keys, payloads and dates across retry and later reinspection", async () => {
    const f = fixture();
    await f.run.scan(f.request());
    const [original] = await store.pendingIntents(accountScope(scan), farFuture);
    expect(original.idempotency_key).toBe(`recon-r5:${fingerprint({
      scope: { stripe_account_id: scan.stripe_account_id, stripe_environment: scan.stripe_environment, stripe_checkout_session_id: "cs_1" },
      action: "observe_payment", payment_status: "succeeded",
    })}`);
    expect(original.transition).toMatchObject({ action: "observe_payment", source: "stripe_api", payment_status: "succeeded", observed_at: observed });
    expect(original.transition).not.toHaveProperty("verified_success_at");
    await store.recordIntentRetry(original.idempotency_key, 0, later, "source_unavailable");
    await f.run.recheckDue(scan, later, farFuture, 10);
    const [retried] = await store.pendingIntents(accountScope(scan), later);
    expect(retried).toMatchObject({ id: original.id, idempotency_key: original.idempotency_key,
      transition_payload: original.transition_payload, transition: original.transition, observed_at: observed,
      payment_case_id: original.payment_case_id, request_fingerprint: original.request_fingerprint,
      content_fingerprint: original.content_fingerprint, created_at: original.created_at,
      state: "pending", attempts: 1, next_attempt_at: later, last_reason: "source_unavailable" });
    expect(await rows("reconciliation_intent")).toHaveLength(1);
  });

  it("isolates account/mode scopes and leaves the unsupported reverse inventory checkpoint untouched", async () => {
    const scopes: ScanScope[] = [scan, { ...scan, stripe_account_id: "acct_other" }, { ...scan, stripe_environment: "production" }];
    for (const s of scopes) {
      const f = fixture(s);
      await f.run.scan(f.request());
    }
    expect(await rows("reconciliation_checkpoint")).toHaveLength(3);
    expect(await rows("reconciliation_recheck")).toHaveLength(3);
    const pending = await rows("reconciliation_intent");
    expect(new Set(pending.map(i => i.idempotency_key)).size).toBe(3);
    for (const s of scopes) {
      const [due] = await store.dueRechecks(accountScope(s), later, 10);
      const [intent] = await store.pendingIntents(accountScope(s), farFuture);
      expect(due).toMatchObject({ stripe_account_id: s.stripe_account_id, stripe_environment: s.stripe_environment });
      expect(intent).toMatchObject({ stripe_account_id: s.stripe_account_id, stripe_environment: s.stripe_environment });
    }
    const reverse: ScanScope = { ...scan, direction: "medusa_to_stripe" };
    const f = fixture(reverse);
    expect(await f.run.scan(f.request())).toMatchObject({ state: "incomplete", reason: "medusa_inventory_not_supported", pages: 0 });
    expect(await store.checkpoint(reverse)).toBeNull();
    expect(f.stripe.listSessions).not.toHaveBeenCalled();
    const foreignBefore = (await rows("reconciliation_recheck")).filter(r => r.stripe_account_id !== scan.stripe_account_id || r.stripe_environment !== scan.stripe_environment);
    await fixture().run.recheckDue(scan, later, farFuture, 10);
    expect((await rows("reconciliation_recheck")).filter(r => r.stripe_account_id !== scan.stripe_account_id || r.stripe_environment !== scan.stripe_environment)).toEqual(foreignBefore);
    expect(await rows("reconciliation_intent")).toEqual(pending);
  });

  it("propagates a real checkpoint revision conflict and resumes the winning durable progress", async () => {
    const f = fixture();
    const commit = store.commitPage.bind(store);
    jest.spyOn(store, "commitPage").mockImplementationOnce(async p => {
      // Another writer wins the revision using a distinct durable receipt.
      await commit({ ...p, pageKey: "r51:competitor" });
      return commit(p);
    });
    await expect(f.run.scan(f.request())).rejects.toMatchObject({ code: "PROGRESS_CONFLICT" });
    expect(await store.checkpoint(scan)).toMatchObject({ revision: 1, page_status: "complete" });
    expect(await rows("reconciliation_page")).toHaveLength(1);
    expect(await rows("reconciliation_intent")).toHaveLength(1);
    const restarted = fixture(scan, new ReconciliationPersistence(sql() as unknown as Connection));
    expect(await restarted.run.scan(restarted.request({ openRevision: undefined }))).toMatchObject({ pages: 0, state: "complete" });
    expect(restarted.stripe.listSessions).not.toHaveBeenCalled();
  });

  it("rejects a contradictory existing intention without updating its content, session or checkpoint", async () => {
    const target = { ...scope, stripe_checkout_session_id: "cs_1" };
    const key = `recon-r5:${fingerprint({ scope: target, action: "observe_payment", payment_status: "succeeded" })}`;
    // Deliberate durable collision fixture: valid R4 data, incompatible with R5's proposal.
    await store.commitRecheck(recheck({ scope: target }), [{ scope: target,
      transition: transition({ idempotency_key: key, payment_status: "pending" }) }]);
    const beforeSession = await store.recheck(target);
    const beforeIntent = await rows("reconciliation_intent");
    const f = fixture();
    await expect(f.run.scan(f.request())).rejects.toMatchObject({ code: "CONTENT_CONFLICT" });
    expect(await store.recheck(target)).toEqual(beforeSession);
    expect(await rows("reconciliation_intent")).toEqual(beforeIntent);
    expect(await rows("reconciliation_page")).toHaveLength(0);
    expect(await store.checkpoint(scan)).toMatchObject({ revision: 0, cursor: null, page_status: "ready" });
  });

  it("marks a recheck terminal only after reading the correlated Order, while leaving the intention unapplied", async () => {
    const f = fixture();
    f.medusa.cartOrders.mockResolvedValueOnce(read("order_cart", { cart_id: "cart_1" }, [{ id: "oc_1", cart_id: "cart_1", order_id: "order_1" }]));
    f.medusa.collectionOrders.mockResolvedValueOnce(read("order_payment_collection", { payment_collection_id: "paycol_1" }, [{ id: "op_1", collection_id: "paycol_1", order_id: "order_1" }]));
    const result = await f.run.scan(f.request());
    expect(result.observations[0].correlation).toMatchObject({ status: "known_order", order_id: "order_1" });
    expect(f.medusa.orders).toHaveBeenCalledWith("order_1");
    expect(await store.recheck({ ...scope, stripe_checkout_session_id: "cs_1" })).toMatchObject({ state: "terminal", reason: "resolved", next_check_at: null });
    expect(await store.dueRechecks(accountScope(scan), farFuture)).toHaveLength(0);
    expect(await rows("reconciliation_intent")).toHaveLength(1);
  });

  it.each(["partial_medusa", "contradictory_amount", "unverified_charge", "contradictory_mode"] as const)(
    "persists %s as recheckable without false Order absence or intention", async kind => {
      const f = fixture();
      if (kind === "partial_medusa") {
        f.medusa.cartOrders.mockResolvedValueOnce({ scope: { entity: "order_cart", filters: { cart_id: "cart_1" }, with_deleted: true }, rows: [], pages: 1, state: "incomplete", reason: "pagination_limit" });
      } else if (kind === "contradictory_amount") {
        const m = await f.medusa.collections("paycol_1");
        m.rows[0].amount = "99";
        f.medusa.collections.mockResolvedValueOnce(m);
      } else if (kind === "unverified_charge") {
        f.stripe.charge.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
      } else {
        f.stripe.listSessions.mockResolvedValueOnce(ok({ sessions: [{ ...f.session(), livemode: true }], has_more: false, next: null }));
      }
      const result = await f.run.scan(f.request());
      expect(result.observations).toHaveLength(1);
      expect(result.observations[0].correlation.status).toBe(kind === "contradictory_amount" || kind === "contradictory_mode" ? "uncertain" : "incomplete");
      expect(await store.recheck({ ...scope, stripe_checkout_session_id: "cs_1" })).toMatchObject({ state: "verification_required", next_check_at: retryAt });
      if (kind === "unverified_charge" || kind === "contradictory_mode")
        expect(await store.recheck({ ...scope, stripe_checkout_session_id: "cs_1" })).toMatchObject({ first_verified_observed_at: null, verified_success_at: null, success_event_id: null });
      expect(await rows("reconciliation_intent")).toHaveLength(0);
    }
  );
});

describe("R4 additive persistence and interruption safety", () => {
  it("does not initialize implicitly, refuses bound collisions, and only opens explicit contiguous completed windows", async () => {
    expect(await store.checkpoint(scan)).toBeNull();
    await expect(store.commitPage(page())).rejects.toMatchObject({ code: "PROGRESS_CONFLICT" });
    const cp = await store.openWindow(scan, window, null);
    expect((await store.openWindow(scan, window, null)).id).toBe(cp.id);
    await expect(
      store.openWindow(scan, { ...window, createdGte: new Date("2026-09-01T00:00:00Z") }, null)
    ).rejects.toMatchObject({ code: "WINDOW_CONFLICT" });
    const next = { createdGte: window.createdLt, createdLt: new Date("2026-10-03T00:00:00Z") };
    await expect(store.openWindow(scan, next, 0)).rejects.toMatchObject({ code: "PROGRESS_CONFLICT" });
    await store.commitPage(page({ complete: true, nextCursor: null }));
    await expect(store.openWindow(scan, { ...next, createdGte: window.createdGte }, 1)).rejects.toMatchObject({
      code: "WINDOW_CONFLICT"
    });
    const opened = await store.openWindow(scan, next, 1);
    expect(opened).toMatchObject({ revision: 2, cursor: null, page_status: "ready", completed_at: null });
    expect((await store.openWindow(scan, next, 1)).revision).toBe(2);
  });

  it("rolls back every page result and its cursor when a later SQL item fails, then accepts the identical page", async () => {
    await store.openWindow(scan, window, null);
    const input = page({ intents: [intent(), intent({ idempotency_key: "recon:reject" })] });
    await sql().raw(
      "ALTER TABLE reconciliation_intent ADD CONSTRAINT test_reject_intent CHECK (idempotency_key <> 'recon:reject')"
    );
    try {
      await expect(store.commitPage(input)).rejects.toMatchObject({ code: "23514" });
      expect(await store.checkpoint(scan)).toMatchObject({ revision: 0, cursor: null, page_status: "ready" });
      for (const table of ["reconciliation_recheck", "reconciliation_intent", "reconciliation_page"] as const)
        expect(await rows(table)).toHaveLength(0);
    } finally {
      await sql().raw("ALTER TABLE reconciliation_intent DROP CONSTRAINT test_reject_intent");
    }
    expect((await store.commitPage(input)).replayed).toBe(false);
    expect(await store.checkpoint(scan)).toMatchObject({ revision: 1, cursor: "cs_next" });
    expect(await rows("reconciliation_intent")).toHaveLength(2);
  });

  it("gives exactly one concurrent different page ownership of a checkpoint revision", async () => {
    await store.openWindow(scan, window, null);
    const results = await Promise.allSettled([
      store.commitPage(page()),
      store.commitPage(page({ pageKey: "page:competitor", nextCursor: "cs_other", rechecks: [], intents: [] }))
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "PROGRESS_CONFLICT" } });
    expect(await rows("reconciliation_page")).toHaveLength(1);
    const cp = await store.checkpoint(scan);
    expect(cp.revision).toBe(1);
    expect(await rows("reconciliation_intent")).toHaveLength(cp.cursor === "cs_next" ? 1 : 0);
  });

  it("deduplicates concurrent identical pages and replays a lost acknowledgement even after later progression", async () => {
    await store.openWindow(scan, window, null);
    const input = page();
    const results = await Promise.all(Array.from({ length: 3 }, () => store.commitPage(input)));
    expect(results.filter((r) => !r.replayed)).toHaveLength(1);
    expect(new Set(results.map((r) => r.receipt.id)).size).toBe(1);
    await store.commitPage(
      page({
        pageKey: "page:second",
        expectedRevision: 1,
        expectedCursor: "cs_next",
        nextCursor: null,
        complete: true,
        rechecks: [],
        intents: []
      })
    );
    // Simulate commit followed by lost response; a new instance has no memory.
    const restarted = new ReconciliationPersistence(sql() as unknown as Connection);
    const replay = await restarted.commitPage(input);
    expect(replay).toEqual({ receipt: results[0].receipt, replayed: true });
    expect(await store.checkpoint(scan)).toMatchObject({ revision: 2, page_status: "complete", cursor: null });
    expect(await rows("reconciliation_intent")).toHaveLength(1);
    await expect(store.commitPage({ ...input, nextCursor: "cs_contradiction" })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT"
    });
    await expect(store.commitPage({ ...input, createdLt: new Date("2026-10-03T00:00:00Z") })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT"
    });
  });

  it("rejects contradictory transition keys including a changed observed date without partial page effects", async () => {
    await store.openWindow(scan, window, null);
    await store.commitPage(page());
    const before = await rows("reconciliation_intent");
    for (const patch of [
      { payment_status: "pending" },
      { observed_at: new Date(observed.getTime() + 1) },
      { payment_case_id: "paycase_other" }
    ]) {
      await expect(
        store.commitPage(
          page({
            pageKey: "page:conflict",
            expectedRevision: 1,
            expectedCursor: "cs_next",
            nextCursor: "cs_conflict",
            rechecks: [recheck({ scope: { ...scope, stripe_checkout_session_id: "cs_new" } })],
            intents: [intent(patch)]
          })
        )
      ).rejects.toMatchObject({ code: "CONTENT_CONFLICT" });
      expect(await rows("reconciliation_intent")).toEqual(before);
      expect(await rows("reconciliation_recheck")).toHaveLength(1);
      expect(await store.checkpoint(scan)).toMatchObject({ revision: 1, cursor: "cs_next" });
    }
  });

  it("serializes a global intent key across concurrent opposite-direction pages", async () => {
    const reverse: ScanScope = { ...scan, direction: "medusa_to_stripe" };
    await store.openWindow(scan, window, null);
    await store.openWindow(reverse, window, null);
    const results = await Promise.allSettled([
      store.commitPage(page({ rechecks: [] })),
      store.commitPage(
        page({
          scope: reverse,
          nextCursor: "payses_next",
          rechecks: [],
          intents: [intent({ observed_at: new Date(observed.getTime() + 1) })]
        })
      )
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "CONTENT_CONFLICT" } });
    expect(await rows("reconciliation_intent")).toHaveLength(1);
    expect(await rows("reconciliation_page")).toHaveLength(1);
    const checkpoints = await rows("reconciliation_checkpoint");
    // expect(checkpoints.map((cp) => cp.revision).sort()).toEqual([0, 1]);

    expect(checkpoints.map((cp: { revision: number }) => cp.revision).sort()).toEqual([0, 1]);
  });

  it("retains immutable normalized payload, key and millisecond dates through SQL retries", async () => {
    await store.openWindow(scan, window, null);
    const success = new Date("2026-10-01T08:00:00Z");
    const t = transition({
      source: "stripe_verified_event",
      stripe_event_id: "evt_success",
      idempotency_key: "stripe-event:acct_fixture:test:evt_success",
      verified_success_at: success,
      stripe_payment_intent_id: "pi_fixture",
      stripe_charge_id: "ch_fixture",
      note: "verification_required"
    });
    await store.commitPage(page({ intents: [{ scope, transition: t }] }));
    const before = (await rows("reconciliation_intent"))[0];
    await store.recordIntentRetry(t.idempotency_key, 0, farFuture, "source_unavailable");
    const [pending] = await store.pendingIntents(scope, farFuture);
    expect(pending.transition).toEqual(t);
    expect(pending.observed_at).toEqual(observed);
    expect(pending.transition).toMatchObject({ verified_success_at: success });
    expect(pending.transition_payload).toEqual(before.transition_payload);
    expect(pending.request_fingerprint).toBe(transitionFingerprint(t));
    expect(pending).toMatchObject({ state: "pending", attempts: 1, last_reason: "source_unavailable" });
    await expect(store.recordIntentRetry(t.idempotency_key, 0, farFuture, "retry_required")).rejects.toMatchObject({
      code: "PROGRESS_CONFLICT"
    });
  });

  it("survives a gap after dossier creation and journal failure, replaying the exact pre-existing intent", async () => {
    await store.openWindow(scan, window, null);
    const t = transition({ note: "retry_required" });
    await store.commitPage(page({ intents: [{ scope, transition: t }] }));
    expect(await rows("payment_case")).toHaveLength(0); // intent was durable first
    await insertReservedCase(); // dedicated fixture simulates caller creating the reserved ID
    await expect(store.acknowledgeApplied(t.idempotency_key)).rejects.toMatchObject({ code: "NOT_APPLIED" });
    await sql().raw(
      "ALTER TABLE payment_history_entry ADD CONSTRAINT test_reject_journal CHECK (note IS DISTINCT FROM 'retry_required')"
    );
    try {
      await expect(tracking().applySystemTransition(t)).rejects.toMatchObject({ code: "23514" });
      expect((await rows("payment_case"))[0].payment_status).toBe("unknown");
      expect(await rows("payment_history_entry")).toHaveLength(0);
      expect((await rows("reconciliation_intent"))[0].state).toBe("pending");
    } finally {
      await sql().raw("ALTER TABLE payment_history_entry DROP CONSTRAINT test_reject_journal");
    }
    const restarted = new ReconciliationPersistence(sql() as unknown as Connection);
    const [pending] = await restarted.pendingIntents(scope, farFuture);
    expect(pending.transition).toEqual(t);
    await tracking().applySystemTransition(pending.transition);
    expect((await restarted.acknowledgeApplied(t.idempotency_key)).state).toBe("applied");
    expect((await rows("payment_case"))[0]).toMatchObject({
      first_verified_observed_at: observed,
      verified_success_at: null
    });
  });

  it("recovers payment-tracking commit before acknowledgement using the same journal entry and date", async () => {
    await store.openWindow(scan, window, null);
    await store.commitPage(page());
    await insertReservedCase();
    const lostResponse = async () => {
      await tracking().applySystemTransition(transition());
      throw new Error("simulated lost response after commit");
    };
    await expect(lostResponse()).rejects.toThrow("simulated lost response");
    expect((await rows("reconciliation_intent"))[0].state).toBe("pending");
    const restarted = new ReconciliationPersistence(sql() as unknown as Connection);
    const [pending] = await restarted.pendingIntents(scope, farFuture);
    const replay = await tracking().applySystemTransition(pending.transition);
    expect(replay.replayed).toBe(true);
    const applied = await restarted.acknowledgeApplied(pending.idempotency_key);
    expect(applied.history_entry_id).toBe(replay.entry.id);
    expect(await restarted.acknowledgeApplied(pending.idempotency_key)).toEqual(applied);
    expect(await rows("payment_history_entry")).toHaveLength(1);
    expect((await rows("payment_history_entry"))[0].occurred_at).toEqual(observed);
    expect(await restarted.pendingIntents(scope, farFuture)).toHaveLength(0);
  });

  it("rechecks an old-window asynchronous session independently after the scan moves on", async () => {
    await store.openWindow(scan, window, null);
    await store.commitPage(page({ nextCursor: null, complete: true }));
    await store.openWindow(scan, { createdGte: window.createdLt, createdLt: new Date("2026-10-03T00:00:00Z") }, 1);
    expect(await store.dueRechecks(scope, farFuture)).toHaveLength(1);
    const before = await store.checkpoint(scan);
    const update = recheck({
      expectedRevision: 1,
      attempts: 1,
      state: "verification_required",
      reason: "verification_required",
      observed_at: new Date("2026-11-03T00:00:00Z"),
      next_check_at: new Date("2026-11-04T00:00:00Z")
    });
    const changed = await store.commitRecheck(update);
    expect(changed).toMatchObject({ revision: 2, attempts: 1, state: "verification_required" });
    expect(await store.commitRecheck(update)).toEqual(changed); // exact retry, no increment
    expect(await store.checkpoint(scan)).toEqual(before);
    await store.commitRecheck({
      ...update,
      expectedRevision: 2,
      attempts: 2,
      state: "terminal",
      reason: "resolved",
      next_check_at: null
    });
    expect(await store.dueRechecks(scope, farFuture)).toHaveLength(0);
  });

  it("serializes concurrent old-session observations and rolls back the session if its intent conflicts", async () => {
    await store.commitRecheck(recheck(), [intent()]);
    const update = recheck({ expectedRevision: 1, attempts: 1, observed_at: new Date("2026-11-03T00:00:00Z") });
    const results = await Promise.allSettled([
      store.commitRecheck(update),
      store.commitRecheck({ ...update, reason: "verification_required" })
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "PROGRESS_CONFLICT" } });
    const before = await rows("reconciliation_recheck");
    await expect(
      store.commitRecheck({ ...update, expectedRevision: 2, attempts: 2 }, [intent({ payment_status: "pending" })])
    ).rejects.toMatchObject({ code: "CONTENT_CONFLICT" });
    expect(await rows("reconciliation_recheck")).toEqual(before);
  });

  it("isolates checkpoint account/mode/direction while sharing a session queue across directions", async () => {
    const scopes: ScanScope[] = [
      scan,
      { ...scan, stripe_environment: "production" },
      { ...scan, stripe_account_id: "acct_other" },
      { ...scan, direction: "medusa_to_stripe" }
    ];
    for (const s of scopes) await store.openWindow(s, window, null);
    await store.commitPage(page());
    for (const s of scopes.slice(1)) expect(await store.checkpoint(s)).toMatchObject({ revision: 0, cursor: null });
    await store.commitPage(page({ scope: scopes[3], nextCursor: "payses_next", rechecks: [], intents: [intent()] }));
    expect(await rows("reconciliation_checkpoint")).toHaveLength(4);
    expect(await rows("reconciliation_intent")).toHaveLength(1); // same business key across directions
    expect(await store.dueRechecks({ ...scope, stripe_environment: "production" }, farFuture)).toHaveLength(0);
    expect(await store.dueRechecks({ ...scope, stripe_account_id: "acct_other" }, farFuture)).toHaveLength(0);
    expect(await rows("reconciliation_recheck")).toHaveLength(1);
    const other = { ...scope, stripe_environment: "production" as const };
    await store.commitRecheck(recheck({ scope: other }), [
      {
        scope: other,
        transition: transition({ payment_case_id: "paycase_production", idempotency_key: "recon:production" })
      }
    ]);
    expect(await rows("reconciliation_recheck")).toHaveLength(2);
    expect(await store.pendingIntents(other, farFuture)).toHaveLength(1);
    await expect(
      store.commitRecheck(recheck({ scope: { ...scope, stripe_checkout_session_id: "cs_crossscope" } }), [
        { scope: { ...scope, stripe_checkout_session_id: "cs_crossscope" }, transition: transition() }
      ])
    ).rejects.toMatchObject({ code: "CONTENT_CONFLICT" });
  });

  it("rejects stable dossier/scope collisions and refuses acknowledgement of a contradictory committed journal", async () => {
    await store.commitRecheck(recheck(), [intent()]);
    const other = { ...scope, stripe_checkout_session_id: "cs_other" };
    await expect(
      store.commitRecheck(recheck({ scope: other }), [
        { scope: other, transition: transition({ idempotency_key: "recon:other" }) }
      ])
    ).rejects.toMatchObject({ code: "SCOPE_CONFLICT" });
    await expect(
      store.commitRecheck(recheck({ expectedRevision: 1, attempts: 1 }), [
        intent({ idempotency_key: "recon:other", payment_case_id: "paycase_other" })
      ])
    ).rejects.toMatchObject({ code: "SCOPE_CONFLICT" });
    expect(await rows("reconciliation_recheck")).toHaveLength(1);
    expect((await rows("reconciliation_recheck"))[0].revision).toBe(1);
    await insertReservedCase();
    await tracking().applySystemTransition(transition({ payment_status: "pending" }));
    await expect(store.acknowledgeApplied("recon:fixture")).rejects.toMatchObject({ code: "CONTENT_CONFLICT" });
    expect((await rows("reconciliation_intent"))[0].state).toBe("pending");
  });

  it("retains first verified observation and event provenance without accepting replacement dates", async () => {
    const evidence = recheck({
      first_verified_observed_at: observed,
      first_verified_source: "stripe_api",
      verified_success_at: new Date("2026-10-01T08:00:00Z"),
      success_event_id: "evt_fixture"
    });
    await store.commitRecheck(evidence);
    const next = { ...evidence, expectedRevision: 1, attempts: 1, observed_at: new Date("2026-11-03T00:00:00Z") };
    await expect(store.commitRecheck({ ...next, first_verified_observed_at: next.observed_at })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT"
    });
    await expect(store.commitRecheck({ ...next, success_event_id: "evt_other" })).rejects.toMatchObject({
      code: "CONTENT_CONFLICT"
    });
    const saved = await store.commitRecheck(next);
    expect(saved.first_verified_observed_at).toEqual(observed);
    expect(saved.verified_success_at).toEqual(evidence.verified_success_at);
  });

  it("enforces SQL uniqueness, no soft deletion and independent temporal constraints outside the service", async () => {
    await store.openWindow(scan, window, null);
    await store.commitPage(page());
    await expect(
      sql().raw(
        "INSERT INTO reconciliation_checkpoint SELECT 'reconcp_duplicate', stripe_account_id, stripe_environment, direction, created_gte, created_lt, cursor, page_status, revision, window_started_at, last_page_committed_at, completed_at, created_at, updated_at, deleted_at FROM reconciliation_checkpoint"
      )
    ).rejects.toMatchObject({ code: "23505" });
    await expect(sql().raw("UPDATE reconciliation_recheck SET deleted_at = now()")).rejects.toMatchObject({
      code: "23514"
    });
    await expect(sql().raw("UPDATE reconciliation_recheck SET state = 'terminal'")).rejects.toMatchObject({
      code: "23514"
    });
    await expect(sql().raw("UPDATE reconciliation_recheck SET verified_success_at = now()")).rejects.toMatchObject({
      code: "23514"
    });
    await expect(sql().raw("UPDATE reconciliation_intent SET state = 'applied'")).rejects.toMatchObject({
      code: "23514"
    });
    await expect(
      sql().raw("UPDATE reconciliation_checkpoint SET cursor = 'email@example.invalid'")
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      sql().raw("UPDATE reconciliation_intent SET transition_payload = transition_payload || ?::jsonb", [
        JSON.stringify({ raw_stripe_payload: {} })
      ])
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("rolls back even the updated checkpoint if writing its final receipt fails", async () => {
    await store.openWindow(scan, window, null);
    await sql().raw(
      "ALTER TABLE reconciliation_page ADD CONSTRAINT test_reject_receipt CHECK (page_key <> 'page:first')"
    );
    try {
      await expect(store.commitPage(page())).rejects.toMatchObject({ code: "23514" });
      expect(await store.checkpoint(scan)).toMatchObject({ revision: 0, cursor: null, page_status: "ready" });
      expect(await rows("reconciliation_intent")).toHaveLength(0);
      expect(await rows("reconciliation_recheck")).toHaveLength(0);
    } finally {
      await sql().raw("ALTER TABLE reconciliation_page DROP CONSTRAINT test_reject_receipt");
    }
  });
});
