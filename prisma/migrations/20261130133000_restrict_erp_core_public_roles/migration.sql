BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

LOCK TABLE public.customers, public.partners, public.projects IN ACCESS EXCLUSIVE MODE;

DO $preflight$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c
    WHERE c.oid IN ('public.customers'::regclass, 'public.partners'::regclass, 'public.projects'::regclass)
      AND (c.relforcerowsecurity OR pg_catalog.pg_get_userbyid(c.relowner) <> current_user
        OR EXISTS (SELECT 1 FROM pg_catalog.pg_policy p WHERE p.polrelid = c.oid))
  ) THEN
    RAISE EXCEPTION 'ERP core table owner or existing RLS configuration differs; do not replace it automatically';
  END IF;
END;
$preflight$;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.customers, public.partners, public.projects FROM PUBLIC;

DO $public_roles$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.customers, public.partners, public.projects FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL PRIVILEGES ON TABLE public.customers, public.partners, public.projects FROM authenticated;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_roles r CROSS JOIN pg_catalog.pg_class c
    WHERE r.rolname IN ('anon', 'authenticated')
      AND c.oid IN ('public.customers'::regclass, 'public.partners'::regclass, 'public.projects'::regclass)
      AND (
        pg_catalog.has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        OR pg_catalog.has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
      )
  ) THEN
    RAISE EXCEPTION 'ERP core public role has inherited or column privileges; migration rolled back';
  END IF;
END;
$public_roles$;

COMMIT;
