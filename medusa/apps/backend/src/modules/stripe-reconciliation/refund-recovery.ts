'use strict';
import {createHash} from 'node:crypto';
import {AsyncLocalStorage} from 'node:async_hooks';
type StripeRefundRequest = { intent:string; currency:string; minor:number }
type StripeRefundEvidence = {
  startStripeRefund:(request:StripeRefundRequest)=>Promise<string|null>;
  recordStripeRefund:(id:string,status:string)=>Promise<void>;
}
const providerContext=new AsyncLocalStorage<StripeRefundEvidence & {key:string;confirm:(id:string)=>Promise<void>}>();

function failure(code) {
  const error=new Error(code);
  Object.assign(error,{code});
  return error;
}

// Used at the provider boundary. An external acknowledgement is committed
// separately from the native Medusa refund transaction.
export function currentRefundOperation() { return providerContext.getStore(); }

export class RefundRecovery {
  constructor(private readonly database: any) {}

  async refund(payment, request, validate?: (transaction: any) => Promise<void>) {
    const {operation_id:operationId,payment_id:paymentId,amount}=request;
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(operationId||'') ||
        !/^pay_[A-Za-z0-9_-]+$/.test(paymentId||'') ||
        typeof amount!=='number' || !Number.isFinite(amount) || amount<=0 || amount>Number.MAX_SAFE_INTEGER) throw failure('REFUND_REQUEST_INVALID');
    const providerKey='a2_refund_'+createHash('sha256').update(operationId).digest('hex');
    await this.database.raw(
      'INSERT INTO reconciliation_refund_operation(operation_id,payment_id,amount,provider_key) VALUES (?,?,?,?) ON CONFLICT DO NOTHING',
      [operationId,paymentId,amount,providerKey]
    );
    // Fail fast when another attempt owns this payment. A waiting transaction
    // must not consume the connection needed by the native Payment service.
    return this.database.transaction(async transaction=>{
      const lock=await transaction.raw('SELECT pg_try_advisory_xact_lock(hashtextextended(?,0)) acquired',['refund:'+paymentId]);
      if (!lock.rows[0].acquired) throw failure('REFUND_IN_PROGRESS');
      if (validate) await validate(transaction);
      const operation=(await transaction.raw('SELECT * FROM reconciliation_refund_operation WHERE operation_id=?',[operationId])).rows[0];
      if (operation.payment_id!==paymentId || Number(operation.amount)!==amount) throw failure('REFUND_OPERATION_CONFLICT');
      if (operation.state==='needs_review') throw failure('REFUND_REVIEW_REQUIRED');
      const native=await payment.retrievePayment(paymentId,{relations:['refunds']});
      const existing=native.refunds.filter(refund=>refund.metadata?.recovery_operation===operationId);
      if (existing.length>1) throw failure('REFUND_LOCAL_DUPLICATE');
      if (operation.state==='completed') {
        if (existing.length!==1) throw failure('REFUND_REVIEW_REQUIRED');
        return native;
      }
      if (existing.length) {
        // A crash may leave a native reservation before the external call.
        // Only a separately persisted provider acknowledgement proves success.
        if (operation.state!=='provider_confirmed' || operation.provider_refund_id!==existing[0].id) {
          await this.database.raw("UPDATE reconciliation_refund_operation SET state='needs_review',updated_at=now() WHERE operation_id=?",[operationId]);
          throw failure('REFUND_REVIEW_REQUIRED');
        }
        await this.database.raw("UPDATE reconciliation_refund_operation SET state='completed',updated_at=now() WHERE operation_id=?",[operationId]);
        return native;
      }
      await this.database.raw('UPDATE reconciliation_refund_operation SET attempts=attempts+1,updated_at=now() WHERE operation_id=?',[operationId]);
      const context={
        key:providerKey,
        startStripeRefund:async ({intent,currency,minor}:StripeRefundRequest)=>{
          // Commit the external request identity before contacting the provider.
          // A retry with no provider ID is safe only within the idempotency window.
          if (operation.attempts===0) await this.database.raw(
            'INSERT INTO public.reconciliation_stripe_refund(operation_id,payment_intent_id,currency,amount_minor) VALUES (?,?,?,?) ON CONFLICT DO NOTHING',
            [operationId,intent,currency,minor]
          );
          const evidence=(await this.database.raw(
            "SELECT *, clock_timestamp() < first_requested_at + interval '12 hours' AS recent FROM public.reconciliation_stripe_refund WHERE operation_id=?",
            [operationId]
          )).rows[0];
          // Historical attempts may predate this evidence table.
          if (!evidence || (!evidence.stripe_refund_id && !evidence.recent)) {
            await this.database.raw("UPDATE reconciliation_refund_operation SET state='needs_review',updated_at=now() WHERE operation_id=?",[operationId]);
            throw failure('REFUND_REVIEW_REQUIRED');
          }
          if (evidence.payment_intent_id!==intent || evidence.currency!==currency ||
              Number(evidence.amount_minor)!==minor) throw failure('REFUND_OPERATION_CONFLICT');
          return evidence.stripe_refund_id;
        },
        recordStripeRefund:async (id:string,status:string)=>{
          const result=await this.database.raw(
            'UPDATE public.reconciliation_stripe_refund SET stripe_refund_id=?,stripe_status=? WHERE operation_id=? AND (stripe_refund_id IS NULL OR stripe_refund_id=?) RETURNING operation_id',
            [id,status,operationId,id]
          );
          if (result.rows.length!==1) throw failure('REFUND_OPERATION_CONFLICT');
          if (['failed','canceled'].includes(status)) {
            await this.database.raw("UPDATE reconciliation_refund_operation SET state='needs_review',updated_at=now() WHERE operation_id=?",[operationId]);
          }
        },
        confirm:async nativeRefundId=>{
          if (typeof nativeRefundId!=='string' || !nativeRefundId) throw failure('REFUND_PROVIDER_REFERENCE_MISSING');
          await this.database.raw("UPDATE reconciliation_refund_operation SET state='provider_confirmed',provider_refund_id=?,updated_at=now() WHERE operation_id=?",[nativeRefundId,operationId]);
        }
      };
      const result=await providerContext.run(context,()=>payment.refundPayment({
        payment_id:paymentId,amount,metadata:{recovery_operation:operationId}
      }));
      const confirmed=(await this.database.raw('SELECT state FROM reconciliation_refund_operation WHERE operation_id=?',[operationId])).rows[0];
      if (confirmed.state!=='provider_confirmed') throw failure('REFUND_PROVIDER_ACK_MISSING');
      await this.database.raw("UPDATE reconciliation_refund_operation SET state='completed',updated_at=now() WHERE operation_id=?",[operationId]);
      return result;
    });
  }
}
