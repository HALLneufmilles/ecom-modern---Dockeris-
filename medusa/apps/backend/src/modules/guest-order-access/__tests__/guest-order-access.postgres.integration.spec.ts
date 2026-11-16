import { knex, type Knex } from "@medusajs/framework/mikro-orm/knex"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { disposablePostgresConfig } from "../../stripe-reconciliation/__tests__/postgres-test-guard"
import { Migration20261026120000 } from "../migrations/Migration20261026120000"
import { Migration20261027160000 } from "../migrations/Migration20261027160000"
import { createStore, GuestOrderAccessTokenService, hashGuestOrderAccessToken, hashGuestOrderSessionToken } from "../service"
const {createFirstGuestAccess}=require("../first-access-prepared.cjs")
const {postgresFirstAccessStore}=require("../first-access-store.cjs")

// Real SQL/locks/rollback on an identity-checked disposable PostgreSQL only.
// Native entity tables below are fictional minimal financial fixtures, not a
// running Medusa/Stripe integration. Never uses .env/DATABASE_URL or main DB.
const config=disposablePostgresConfig()
let admin: Knex, db: Knex, owned=false
let access: GuestOrderAccessTokenService
let first: (input: {cartId:string;stripeSessionId:string})=>Promise<any>
const input={cartId:"cart_fixture",stripeSessionId:"cs_fixture"}
const tables=["order","cart","order_cart","order_payment_collection","cart_payment_collection","payment_collection","payment","capture","refund","reconciliation_checkout_receipt","reconciliation_refund_operation","reconciliation_admin_refund","guest_order_access","guest_order_session"]
const issue=()=>first(input)
jest.setTimeout(30000)
beforeAll(async()=>{
 admin=knex({client:"pg",connection:{...config,database:"postgres"}})
 await admin.raw('CREATE DATABASE ??',[config.database]);owned=true
 db=knex({client:"pg",connection:config,pool:{min:0,max:8}})
 await db.raw(`
 CREATE TABLE "order" (id text PRIMARY KEY,status text,customer_id text,currency_code text,deleted_at timestamptz);
 CREATE TABLE cart (id text PRIMARY KEY,customer_id text,completed_at timestamptz,deleted_at timestamptz);
 CREATE TABLE order_cart (order_id text,cart_id text,deleted_at timestamptz);
 CREATE TABLE order_payment_collection (order_id text,payment_collection_id text,deleted_at timestamptz);
 CREATE TABLE cart_payment_collection (cart_id text,payment_collection_id text,deleted_at timestamptz);
 CREATE TABLE payment_collection (id text PRIMARY KEY,amount numeric,currency_code text,deleted_at timestamptz);
 CREATE TABLE payment (id text PRIMARY KEY,payment_collection_id text,payment_session_id text,provider_id text,amount numeric,currency_code text,captured_at timestamptz,canceled_at timestamptz,deleted_at timestamptz,data jsonb);
 CREATE TABLE capture (id text PRIMARY KEY,payment_id text,amount numeric,deleted_at timestamptz);
 CREATE TABLE refund (id text,payment_id text,deleted_at timestamptz);
 CREATE TABLE reconciliation_refund_operation (payment_id text);
 CREATE TABLE reconciliation_admin_refund (payment_id text);
 `)
 await db.raw(readFileSync(join(__dirname,"../../stripe-reconciliation/prepared-migrations/checkout-receipt.sql"),"utf8"))
 for(const Migration of [Migration20261026120000,Migration20261027160000]){
  const sql:string[]=[]
  await Migration.prototype.up.call({addSql:(text:string)=>sql.push(text)} as any)
  for(const text of sql)await db.raw(text)
 }
 access=new GuestOrderAccessTokenService(createStore(db as any))
 first=createFirstGuestAccess({secret:"fictional-first-access-secret-".repeat(3),store:postgresFirstAccessStore(db)})
})
afterAll(async()=>{
 if(db)await db.destroy()
 try {if(owned)await admin.raw('DROP DATABASE ??',[config.database])} finally {if(admin)await admin.destroy()}
})
beforeEach(async()=>{
 for(const table of tables)await db(table).delete()
 await db("order").insert({id:"order_fixture",status:"pending",currency_code:"eur"})
 await db("cart").insert({id:input.cartId,completed_at:new Date()})
 await db("order_cart").insert({order_id:"order_fixture",cart_id:input.cartId})
 await db("order_payment_collection").insert({order_id:"order_fixture",payment_collection_id:"paycol_fixture"})
 await db("cart_payment_collection").insert({cart_id:input.cartId,payment_collection_id:"paycol_fixture"})
 await db("payment_collection").insert({id:"paycol_fixture",amount:10,currency_code:"eur"})
 await db("payment").insert({id:"pay_fixture",payment_collection_id:"paycol_fixture",payment_session_id:"payses_fixture",provider_id:"pp_stripe-checkout_stripe-checkout",amount:10,currency_code:"eur",captured_at:new Date(),data:{id:input.stripeSessionId,session_id:"payses_fixture",cart_id:input.cartId,payment_collection_id:"paycol_fixture",amount_total:1000,expected_total:10,currency:"eur"}})
 await db("capture").insert({id:"cap_fixture",payment_id:"pay_fixture",amount:10})
 await db("reconciliation_checkout_receipt").insert({stripe_session_id:input.stripeSessionId,stripe_account_id:"acct_fixture",cart_id:input.cartId,payment_session_id:"payses_fixture",payment_collection_id:"paycol_fixture",amount_minor:1000,currency:"eur",state:"completed",order_id:"order_fixture"})
})

describe("first access PostgreSQL transaction and financial eligibility",()=>{
 test("concurrent first returns and response recovery keep one hash, 90 days, and existing sessions",async()=>{
  const [a,b]=await Promise.all([issue(),issue()]);expect(a).toEqual(b)
  expect(await db("guest_order_access")).toHaveLength(1)
  const row=await db("guest_order_access").first();expect(row.token_hash).toBe(hashGuestOrderAccessToken(a.token))
  expect(JSON.stringify(row)).not.toContain(a.token)
  expect(+a.expiresAt-Date.now()).toBeGreaterThan(89*86400000)
  const session=await access.exchange(a.orderId,a.token);expect(session).not.toBeNull()
  expect((await db("guest_order_session").first()).session_hash).toBe(hashGuestOrderSessionToken(session!.token))
  expect(+session!.expiresAt-Date.now()).toBeGreaterThan(23*3600000)
  expect((await issue()).token).toBe(a.token)
  expect(await access.verifySession(a.orderId,session!.token)).toBe(true)
 })
 test.each([
  ['unpaid completed order',async()=>{await db("order").update({status:"completed"});await db("capture").delete()}],
  ['wrong session',async()=>{await db("reconciliation_checkout_receipt").update({stripe_session_id:"cs_other"})}],
  ['wrong cart',async()=>{await db("order_cart").update({cart_id:"cart_other"})}],
  ['wrong amount',async()=>{await db("reconciliation_checkout_receipt").update({amount_minor:1001})}],
  ['wrong currency',async()=>{await db("reconciliation_checkout_receipt").update({currency:"usd"})}],
  ['unfinalized receipt',async()=>{await db("reconciliation_checkout_receipt").update({state:"pending"})}],
  ['Customer order',async()=>{await db("order").update({customer_id:"cus_fixture"})}],
  ['Customer cart',async()=>{await db("cart").update({customer_id:"cus_fixture"})}],
  ['deleted association',async()=>{await db("order_payment_collection").update({deleted_at:new Date()})}],
  ['canceled payment',async()=>{await db("payment").update({canceled_at:new Date()})}],
  ['refund',async()=>{await db("refund").insert({id:"ref_fixture",payment_id:"pay_fixture"})}],
  ['uncertain refund',async()=>{await db("reconciliation_refund_operation").insert({payment_id:"pay_fixture"})}],
  ['Admin refund',async()=>{await db("reconciliation_admin_refund").insert({payment_id:"pay_fixture"})}],
  ['ambiguous order',async()=>{await db("order_cart").insert({order_id:"order_other",cart_id:input.cartId})}],
 ] as Array<[string,()=>Promise<void>]>)('refuses %s without issuance',async(_name,mutate)=>{
  await mutate();expect(await issue()).toBeNull();expect(await db("guest_order_access")).toHaveLength(0)
 })
 test.each(["revoked_at","deleted_at","expires_at"])("history including %s cannot be resurrected",async column=>{
  await issue();await db("guest_order_access").update({[column]:new Date(Date.now()-1000)})
  expect(await issue()).toBeNull();expect(await db("guest_order_access")).toHaveLength(1)
 })
 test("failed insert rolls back and releases locks for a later recovery",async()=>{
  const wrapped=postgresFirstAccessStore(db)
  const failing=createFirstGuestAccess({secret:"fictional-first-access-secret-".repeat(3),store:{withCorrelatedOrderLock:(c:string,s:string,fn:any)=>wrapped.withCorrelatedOrderLock(c,s,(tx:any,o:string)=>fn({...tx,createAccess:async(record:any)=>{await tx.createAccess(record);throw Error("fictional interruption")}},o))}})
  await expect(failing(input)).rejects.toThrow("fictional interruption")
  expect(await db("guest_order_access")).toHaveLength(0);expect(await issue()).not.toBeNull()
 })
 test("explicit renewal/revocation retain their protections and first return never overwrites them",async()=>{
  const a=await issue(),session=await access.exchange(a.orderId,a.token)
  const b=await access.renew(a.orderId)
  expect(await issue()).toBeNull();expect(await access.verify(a.orderId,a.token)).toBe(false)
  expect(await access.verifySession(a.orderId,session!.token)).toBe(false)
  expect(await access.verify(a.orderId,b.token)).toBe(true)
  await access.revoke(a.orderId);expect(await access.exchange(a.orderId,b.token)).toBeNull()
 })
 test("expired sessions and access hashes are refused",async()=>{
  const a=await issue(),session=await access.exchange(a.orderId,a.token)
  expect(await access.verifySession("order_other",session!.token)).toBe(false)
  await db("guest_order_session").update({expires_at:new Date(Date.now()-1000)})
  expect(await access.verifySession(a.orderId,session!.token)).toBe(false)
  await db("guest_order_access").update({expires_at:new Date(Date.now()-1000)})
  expect(await access.verify(a.orderId,a.token)).toBe(false)
 })
 test("concurrent renewal and first return preserve the last explicit access",async()=>{
  const a=await issue()
  const [,renewed]=await Promise.all([issue(),access.renew(a.orderId)])
  expect(await issue()).toBeNull();expect(await access.verify(a.orderId,renewed.token)).toBe(true)
 })
 test("two concurrent renewals retain exactly one active token",async()=>{
  const a=await issue(),tokens=await Promise.all([access.renew(a.orderId),access.renew(a.orderId)])
  const valid=await Promise.all(tokens.map(value=>access.verify(a.orderId,value.token)))
  expect(valid.filter(Boolean)).toHaveLength(1)
  expect(await db("guest_order_access").whereNull("revoked_at")).toHaveLength(1)
 })
 test("an exchange concurrent with renewal cannot leave an old session valid",async()=>{
  const a=await issue()
  const [session]=await Promise.all([access.exchange(a.orderId,a.token),access.renew(a.orderId)])
  if(session)expect(await access.verifySession(a.orderId,session.token)).toBe(false)
 })
})
