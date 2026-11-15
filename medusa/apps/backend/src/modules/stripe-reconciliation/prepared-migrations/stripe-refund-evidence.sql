-- Applied only after refund-recovery.sql, in the controlled A2 transaction.
CREATE TABLE public.reconciliation_stripe_refund (
  operation_id text PRIMARY KEY REFERENCES public.reconciliation_refund_operation(operation_id),
  payment_intent_id text NOT NULL,
  currency text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  first_requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  stripe_refund_id text UNIQUE,
  stripe_status text,
  CHECK ((stripe_refund_id IS NULL) = (stripe_status IS NULL))
);
CREATE TABLE public.reconciliation_admin_refund (
  native_refund_id text PRIMARY KEY,
  payment_id text NOT NULL,
  payment_intent_id text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL,
  stripe_refund_id text UNIQUE,
  stripe_status text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((stripe_refund_id IS NULL) = (stripe_status IS NULL))
);
CREATE INDEX reconciliation_admin_refund_payment ON public.reconciliation_admin_refund(payment_id);
