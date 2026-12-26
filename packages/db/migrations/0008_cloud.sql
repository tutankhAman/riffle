CREATE TABLE provider_usage (
 day date NOT NULL DEFAULT CURRENT_DATE,
 service text NOT NULL,
 requests bigint NOT NULL DEFAULT 0,
 units bigint NOT NULL DEFAULT 0,
 PRIMARY KEY(day, service)
);
--> statement-breakpoint
CREATE TABLE import_jobs (
 book text PRIMARY KEY REFERENCES private_books(id) ON DELETE CASCADE,
 generation text NOT NULL,
 language text NOT NULL,
 provider_id text,
 cursor_page integer NOT NULL DEFAULT 0,
 leased_until timestamptz
);
--> statement-breakpoint
CREATE TABLE media_purges (book text PRIMARY KEY);
--> statement-breakpoint
CREATE FUNCTION mark_purge() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.original LIKE 'r2:%' THEN
  INSERT INTO media_purges(book) VALUES (OLD.id) ON CONFLICT DO NOTHING;
 END IF;
 RETURN OLD;
END $$;
--> statement-breakpoint
CREATE TRIGGER private_book_purge AFTER DELETE ON private_books
 FOR EACH ROW EXECUTE FUNCTION mark_purge();
