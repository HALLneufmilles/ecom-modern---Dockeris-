CREATE TABLE public.reconciliation_refund_operation (
  operation_id text PRIMARY KEY,
  payment_id text NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','provider_confirmed','completed','needs_review')),
  provider_key text NOT NULL UNIQUE,
  provider_refund_id text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
