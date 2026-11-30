BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

LOCK TABLE public."customers", public."partners", public."projects" IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE public."customer_record_numbers" (
  "record_id" TEXT PRIMARY KEY REFERENCES public."customers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "number" INTEGER GENERATED ALWAYS AS IDENTITY NOT NULL,
  CONSTRAINT "customer_record_numbers_positive" CHECK ("number" > 0)
);
CREATE UNIQUE INDEX "customer_record_numbers_number_key" ON public."customer_record_numbers" ("number");
ALTER TABLE public."customer_record_numbers" ENABLE ROW LEVEL SECURITY;
INSERT INTO public."customer_record_numbers" ("record_id", "number") OVERRIDING SYSTEM VALUE
SELECT "id", row_number() OVER (ORDER BY "createdAt", "id")::integer
FROM public."customers";
SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence('public.customer_record_numbers', 'number'),
  COALESCE((SELECT max("number")::bigint FROM public."customer_record_numbers"), 0) + 1, false);

CREATE TABLE public."partner_record_numbers" (
  "record_id" TEXT PRIMARY KEY REFERENCES public."partners" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "number" INTEGER GENERATED ALWAYS AS IDENTITY NOT NULL,
  CONSTRAINT "partner_record_numbers_positive" CHECK ("number" > 0)
);
CREATE UNIQUE INDEX "partner_record_numbers_number_key" ON public."partner_record_numbers" ("number");
ALTER TABLE public."partner_record_numbers" ENABLE ROW LEVEL SECURITY;
INSERT INTO public."partner_record_numbers" ("record_id", "number") OVERRIDING SYSTEM VALUE
SELECT "id", row_number() OVER (ORDER BY "createdAt", "id")::integer
FROM public."partners";
SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence('public.partner_record_numbers', 'number'),
  COALESCE((SELECT max("number")::bigint FROM public."partner_record_numbers"), 0) + 1, false);

CREATE TABLE public."project_record_numbers" (
  "record_id" TEXT PRIMARY KEY REFERENCES public."projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "number" INTEGER GENERATED ALWAYS AS IDENTITY NOT NULL,
  CONSTRAINT "project_record_numbers_positive" CHECK ("number" > 0)
);
CREATE UNIQUE INDEX "project_record_numbers_number_key" ON public."project_record_numbers" ("number");
ALTER TABLE public."project_record_numbers" ENABLE ROW LEVEL SECURITY;
INSERT INTO public."project_record_numbers" ("record_id", "number") OVERRIDING SYSTEM VALUE
SELECT "id", row_number() OVER (ORDER BY "createdAt", "id")::integer
FROM public."projects";
SELECT pg_catalog.setval(pg_catalog.pg_get_serial_sequence('public.project_record_numbers', 'number'),
  COALESCE((SELECT max("number")::bigint FROM public."project_record_numbers"), 0) + 1, false);

CREATE FUNCTION public."allocate_erp_record_number"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $allocate$
BEGIN
  IF TG_TABLE_SCHEMA <> 'public' OR TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Unexpected ERP record number trigger invocation';
  END IF;
  CASE TG_TABLE_NAME
    WHEN 'customers' THEN
      INSERT INTO public."customer_record_numbers" ("record_id") VALUES (NEW."id");
    WHEN 'partners' THEN
      INSERT INTO public."partner_record_numbers" ("record_id") VALUES (NEW."id");
    WHEN 'projects' THEN
      INSERT INTO public."project_record_numbers" ("record_id") VALUES (NEW."id");
    ELSE RAISE EXCEPTION 'Unknown ERP record number source';
  END CASE;
  RETURN NEW;
END;
$allocate$;

CREATE TRIGGER "customers_allocate_record_number" AFTER INSERT ON public."customers"
FOR EACH ROW EXECUTE FUNCTION public."allocate_erp_record_number"();
CREATE TRIGGER "partners_allocate_record_number" AFTER INSERT ON public."partners"
FOR EACH ROW EXECUTE FUNCTION public."allocate_erp_record_number"();
CREATE TRIGGER "projects_allocate_record_number" AFTER INSERT ON public."projects"
FOR EACH ROW EXECUTE FUNCTION public."allocate_erp_record_number"();

REVOKE ALL ON TABLE public."customer_record_numbers", public."partner_record_numbers", public."project_record_numbers" FROM PUBLIC;
REVOKE ALL ON SEQUENCE public."customer_record_numbers_number_seq", public."partner_record_numbers_number_seq", public."project_record_numbers_number_seq" FROM PUBLIC;
REVOKE ALL ON FUNCTION public."allocate_erp_record_number"() FROM PUBLIC;
DO $privileges$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public."customer_record_numbers", public."partner_record_numbers", public."project_record_numbers" FROM "anon";
    REVOKE ALL ON SEQUENCE public."customer_record_numbers_number_seq", public."partner_record_numbers_number_seq", public."project_record_numbers_number_seq" FROM "anon";
    REVOKE ALL ON FUNCTION public."allocate_erp_record_number"() FROM "anon";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public."customer_record_numbers", public."partner_record_numbers", public."project_record_numbers" FROM "authenticated";
    REVOKE ALL ON SEQUENCE public."customer_record_numbers_number_seq", public."partner_record_numbers_number_seq", public."project_record_numbers_number_seq" FROM "authenticated";
    REVOKE ALL ON FUNCTION public."allocate_erp_record_number"() FROM "authenticated";
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'service_role') THEN
    REVOKE ALL ON TABLE public."customer_record_numbers", public."partner_record_numbers", public."project_record_numbers" FROM "service_role";
    REVOKE ALL ON SEQUENCE public."customer_record_numbers_number_seq", public."partner_record_numbers_number_seq", public."project_record_numbers_number_seq" FROM "service_role";
    REVOKE ALL ON FUNCTION public."allocate_erp_record_number"() FROM "service_role";
  END IF;
END;
$privileges$;

COMMIT;
