CREATE TABLE "catalog_revision" (
  "singleton" boolean PRIMARY KEY DEFAULT true CHECK ("singleton"),
  "revision" uuid NOT NULL DEFAULT gen_random_uuid()
);
--> statement-breakpoint
INSERT INTO "catalog_revision" DEFAULT VALUES;
--> statement-breakpoint
CREATE FUNCTION bump_catalog_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE catalog_revision SET revision = gen_random_uuid();
  RETURN NULL;
END;
$$;
--> statement-breakpoint
DO $$
DECLARE target text;
BEGIN
  FOREACH target IN ARRAY ARRAY['books','editions','ideas','catalog_manifests','source_segments','idea_support']
  LOOP
    EXECUTE format('CREATE TRIGGER invalidate_catalog AFTER INSERT OR DELETE OR UPDATE OR TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION bump_catalog_revision()', target);
  END LOOP;
END;
$$;
