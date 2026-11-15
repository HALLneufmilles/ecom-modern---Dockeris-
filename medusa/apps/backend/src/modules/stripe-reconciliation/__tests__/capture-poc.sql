-- POC only: simplified technical projection, not a Medusa migration or deployed schema.
CREATE TABLE payment_collection (id text PRIMARY KEY, status text, deleted_at timestamptz);
CREATE TABLE payment_session (id text PRIMARY KEY, payment_collection_id text REFERENCES payment_collection(id) ON DELETE CASCADE, status text, provider_id text, deleted_at timestamptz);
CREATE TABLE cart (id text PRIMARY KEY, deleted_at timestamptz);
CREATE TABLE "order" (id text PRIMARY KEY, status text, deleted_at timestamptz);
CREATE TABLE cart_payment_collection (id text PRIMARY KEY, cart_id text REFERENCES cart(id) ON DELETE CASCADE, payment_collection_id text REFERENCES payment_collection(id) ON DELETE CASCADE, deleted_at timestamptz);
CREATE TABLE order_cart (id text PRIMARY KEY, order_id text REFERENCES "order"(id) ON DELETE CASCADE, cart_id text REFERENCES cart(id) ON DELETE CASCADE, deleted_at timestamptz);
CREATE TABLE order_payment_collection (id text PRIMARY KEY, order_id text REFERENCES "order"(id) ON DELETE CASCADE, payment_collection_id text REFERENCES payment_collection(id) ON DELETE CASCADE, deleted_at timestamptz);
CREATE TABLE capture_journal (id bigserial PRIMARY KEY, entity text NOT NULL, operation text NOT NULL, old_values jsonb, new_values jsonb);
CREATE FUNCTION capture_technical() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_projection jsonb; new_projection jsonb;
BEGIN
  -- Whitelist only technical identifiers, state and relationships, never payloads.
  IF TG_OP <> 'INSERT' THEN old_projection := to_jsonb(OLD) - ARRAY(SELECT key FROM jsonb_object_keys(to_jsonb(OLD)) key WHERE key NOT IN ('id','status','provider_id','deleted_at','payment_collection_id','cart_id','order_id')); END IF;
  IF TG_OP <> 'DELETE' THEN new_projection := to_jsonb(NEW) - ARRAY(SELECT key FROM jsonb_object_keys(to_jsonb(NEW)) key WHERE key NOT IN ('id','status','provider_id','deleted_at','payment_collection_id','cart_id','order_id')); END IF;
  INSERT INTO capture_journal(entity, operation, old_values, new_values) VALUES (TG_TABLE_NAME, TG_OP, old_projection, new_projection);
  RETURN NULL;
END $$;
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['payment_session','payment_collection','cart','order','cart_payment_collection','order_cart','order_payment_collection'] LOOP
    EXECUTE format('CREATE TRIGGER capture_rows AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION capture_technical()', t);
  END LOOP;
END $$;
