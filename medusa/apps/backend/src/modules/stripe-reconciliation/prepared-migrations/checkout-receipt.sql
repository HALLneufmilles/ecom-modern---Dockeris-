CREATE TABLE public.reconciliation_checkout_receipt (
  stripe_session_id text PRIMARY KEY CHECK (stripe_session_id ~ '^cs_[A-Za-z0-9_]+$'),
  stripe_account_id text NOT NULL,
  cart_id text NOT NULL,
  payment_session_id text NOT NULL,
  payment_collection_id text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','completed','needs_review','compensated')),
  order_id text,
  attempts integer NOT NULL DEFAULT 0,
  last_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reconciliation_checkout_pending ON public.reconciliation_checkout_receipt(updated_at)
  WHERE state='pending';
