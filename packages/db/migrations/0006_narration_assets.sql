CREATE TABLE "narration_assets" (
 "key" text PRIMARY KEY NOT NULL,
 "edition_id" text NOT NULL REFERENCES "editions"("id"),
 "reserved_until" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "narration_assets_edition_id_index" ON "narration_assets" ("edition_id");
