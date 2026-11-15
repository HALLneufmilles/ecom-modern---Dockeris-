import { type Charge, type Intent, type Read, type References, type Session } from "./stripe-reader"

export type FinancialStatus = "unpaid" | "pending" | "expired" | "failed" | "no_payment_required" | "succeeded" | "partially_refunded" | "refunded" | "unknown"
export type Classification = { financial_status: FinancialStatus; attribution: "review" | "candidate"; evidence: "consistent" | "insufficient" | "contradictory"; order_status: "not_checked"; verified_success_at: null; success_source: null }
type Input = { account: Read<string>; expected_account: string; expected_livemode: boolean; session: Read<Session>; intent?: Read<Intent>; charge?: Read<Charge> }
const result = (financial_status: FinancialStatus, evidence: Classification["evidence"], attribution: Classification["attribution"] = "review"): Classification => ({ financial_status, evidence, attribution, order_status: "not_checked", verified_success_at: null, success_source: null })
const sameRefs = (a: References, b: References) => (Object.keys(a) as (keyof References)[]).every(k => !a[k] || !b[k] || a[k] === b[k])
const money = (n: number | null) => n !== null && Number.isSafeInteger(n) && n >= 0

// Financial proof is independent of project attribution. Candidate is only a
// consistent declaration, never confirmed ownership or a Medusa Order lookup.
export function classifySession(input: Input): Classification {
  if (!input.account.ok || !input.session.ok) return result("unknown", "insufficient")
  const s = input.session.value
  if (!/^acct_[A-Za-z0-9]+$/.test(input.account.value) || input.account.value !== input.expected_account || s.livemode !== input.expected_livemode) return result("unknown", "contradictory")
  const r = s.references
  if ((r.project && r.project !== "MVDW") || (r.environment && r.environment !== (s.livemode ? "production" : "test")) || (s.client_reference_id && r.cart && s.client_reference_id !== r.cart) || (r.expected_total && (!/^\d+$/.test(r.expected_total) || Number(r.expected_total) !== s.amount))) return result("unknown", "contradictory")
  let attribution: Classification["attribution"] = r.project === "MVDW" && r.environment && r.cart && r.collection && r.payment_session && r.expected_total && s.client_reference_id === r.cart ? "candidate" : "review"
  if (s.mode !== "payment") return result("unknown", "insufficient", attribution)
  if (input.intent && !input.intent.ok || input.charge && !input.charge.ok) return result("unknown", "insufficient", attribution)
  const p = input.intent?.ok ? input.intent.value : undefined
  const c = input.charge?.ok ? input.charge.value : undefined
  if (p && (p.id !== s.payment_intent_id || p.livemode !== s.livemode || !sameRefs(r, p.references))) return result("unknown", "contradictory")
  if (p && ((p.references.project && p.references.project !== "MVDW") || (p.references.environment && p.references.environment !== (s.livemode ? "production" : "test")) || (p.references.expected_total && (!/^\d+$/.test(p.references.expected_total) || Number(p.references.expected_total) !== p.amount)) || (p.references.cart && s.client_reference_id && p.references.cart !== s.client_reference_id))) return result("unknown", "contradictory")
  if (p && (!p.references.project || !p.references.environment || !p.references.cart || !p.references.collection || !p.references.payment_session || !p.references.expected_total)) attribution = "review"
  if (c && (!p || c.id !== p.charge_id || c.payment_intent_id !== p.id || c.livemode !== s.livemode)) return result("unknown", "contradictory")
  if (p && (s.amount !== p.amount || !s.currency || s.currency !== p.currency) || c && (c.amount !== p!.amount || c.currency !== p!.currency)) return result("unknown", "contradictory")
  if (s.payment_status === "no_payment_required") return p && p.amount_received > 0 ? result("unknown", "contradictory") : result("no_payment_required", "consistent", attribution)
  if (s.payment_status === "unpaid") {
    if (p && (p.status === "succeeded" || p.amount_received > 0) || c && c.captured && c.amount_captured > 0) return result("unknown", "contradictory")
    if (s.status === "expired") return result("expired", "consistent", attribution)
    if (p?.status === "canceled" || p?.status === "requires_payment_method") return result("failed", "consistent", attribution)
    if (p?.status === "processing" || s.status === "complete") return result("pending", "consistent", attribution)
    return result("unpaid", "consistent", attribution)
  }
  if (s.payment_status !== "paid") return result("unknown", "insufficient", attribution)
  if (!p || !c) return result("unknown", "insufficient", attribution)
  if (!money(s.amount) || !money(p.amount_received) || !money(c.amount_captured) || !money(c.amount_refunded) || !s.amount) return result("unknown", "insufficient", attribution)
  if (s.status !== "complete" || p.status !== "succeeded" || c.status !== "succeeded" || !c.paid || !c.captured || p.amount_received !== s.amount || c.amount_captured !== s.amount || c.amount_refunded > c.amount_captured || c.refunded !== (c.amount_refunded === c.amount_captured)) return result("unknown", "contradictory")
  return result(c.amount_refunded === c.amount_captured ? "refunded" : c.amount_refunded > 0 ? "partially_refunded" : "succeeded", "consistent", attribution)
}

