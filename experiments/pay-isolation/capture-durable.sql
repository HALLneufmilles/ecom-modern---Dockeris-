-- Candidate additive capture migration. Laboratory only, outside Medusa discovery.
-- Run transactionally as the migration owner of the seven public tables.
CREATE SCHEMA reconciliation_capture;
REVOKE ALL ON SCHEMA reconciliation_capture FROM PUBLIC;
CREATE TABLE reconciliation_capture.event (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity text NOT NULL CHECK (entity IN ('cart','order','payment_collection','payment_session',
    'cart_payment_collection','order_cart','order_payment_collection')),
  operation text NOT NULL CHECK (operation IN ('INSERT','UPDATE','DELETE')),
  old_values jsonb,
  new_values jsonb
);
REVOKE ALL ON reconciliation_capture.event FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA reconciliation_capture FROM PUBLIC;

CREATE FUNCTION reconciliation_capture.record_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE previous_values jsonb; next_values jsonb;
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_TABLE_NAME NOT IN
    ('cart','order','payment_collection','payment_session',
     'cart_payment_collection','order_cart','order_payment_collection') THEN
    RAISE EXCEPTION 'Unexpected capture relation';
  END IF;
  IF TG_OP <> 'INSERT' THEN
    previous_values := to_jsonb(OLD) - ARRAY(
      SELECT key FROM jsonb_object_keys(to_jsonb(OLD)) key
      WHERE key NOT IN ('id','status','provider_id','deleted_at','payment_collection_id','cart_id','order_id'));
  END IF;
  IF TG_OP <> 'DELETE' THEN
    next_values := to_jsonb(NEW) - ARRAY(
      SELECT key FROM jsonb_object_keys(to_jsonb(NEW)) key
      WHERE key NOT IN ('id','status','provider_id','deleted_at','payment_collection_id','cart_id','order_id'));
  END IF;
  INSERT INTO reconciliation_capture.event(entity, operation, old_values, new_values)
    VALUES (TG_TABLE_NAME, TG_OP, previous_values, next_values);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION reconciliation_capture.record_change() FROM PUBLIC;

CREATE FUNCTION reconciliation_capture.reject_truncate() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Capture requires row operations; TRUNCATE refused' USING ERRCODE = '55000';
END $$;
REVOKE ALL ON FUNCTION reconciliation_capture.reject_truncate() FROM PUBLIC;

DO $$ DECLARE table_name text; BEGIN
  FOREACH table_name IN ARRAY ARRAY['cart','order','payment_collection','payment_session',
    'cart_payment_collection','order_cart','order_payment_collection'] LOOP
    EXECUTE format('CREATE TRIGGER reconciliation_capture_rows AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION reconciliation_capture.record_change()', table_name);
    EXECUTE format('ALTER TABLE public.%I ENABLE ALWAYS TRIGGER reconciliation_capture_rows', table_name);
    EXECUTE format('CREATE TRIGGER reconciliation_capture_truncate BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION reconciliation_capture.reject_truncate()', table_name);
    EXECUTE format('ALTER TABLE public.%I ENABLE ALWAYS TRIGGER reconciliation_capture_truncate', table_name);
  END LOOP;
END $$;
