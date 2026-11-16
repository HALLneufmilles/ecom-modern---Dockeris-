-- Prepared only: do not apply without explicit authorization.
-- The runtime role needs SELECT, INSERT and UPDATE on this table; no DELETE,
-- TRUNCATE, ownership or schema-creation privilege is required for exchanges.
CREATE TABLE public.a2_guest_exchange_limit (
  bucket_key text PRIMARY KEY CHECK (bucket_key ~ '^[a-f0-9]{64}$'),
  window_start timestamptz NOT NULL,
  attempts integer NOT NULL CHECK (attempts BETWEEN 0 AND 20),
  attempt_times timestamptz[] NOT NULL,
  CHECK (cardinality(attempt_times) = attempts)
);
