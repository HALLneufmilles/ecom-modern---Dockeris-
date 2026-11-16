-- Prepared only: never apply without separate authorization.
-- Replay claims require INSERT; a separately authorized maintenance process
-- must remove expired claims. The request handler must not delete them.
CREATE TABLE public.a2_guest_internal_nonce (
  nonce_hash text PRIMARY KEY CHECK (nonce_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz NOT NULL
);
CREATE INDEX a2_guest_internal_nonce_expiry ON public.a2_guest_internal_nonce (expires_at);
