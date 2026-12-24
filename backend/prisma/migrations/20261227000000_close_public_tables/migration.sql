-- Supabase lets anyone with the site's public key use every new table in "public" unless the table
-- is closed. Only the API may read or change our data, and it connects as the tables' owner, which
-- these rules do not affect.

ALTER TABLE "WhatsAppMessage" ENABLE ROW LEVEL SECURITY;
-- Prisma's own list of applied migrations. It does not exist yet in a shadow or test database.
ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM %I', current_schema(), r);
      -- Tables added by later migrations start closed too.
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA %I REVOKE ALL ON TABLES FROM %I', current_schema(), r);
    END IF;
  END LOOP;
END $$;

ALTER FUNCTION reject_audit_mutation() SET search_path = '';
