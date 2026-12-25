CREATE TABLE "catalog_manifests" (
	"edition_id" text PRIMARY KEY NOT NULL,
	"metadata" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_segments" (
	"edition_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"id" text NOT NULL,
	"chapter" text NOT NULL,
	"page" integer,
	"content" text NOT NULL,
	CONSTRAINT "source_segments_edition_id_ordinal_pk" PRIMARY KEY("edition_id","ordinal")
);
--> statement-breakpoint
CREATE TABLE "idea_support" (
	"idea_id" text PRIMARY KEY NOT NULL,
	"edition_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"start" integer NOT NULL,
	"end" integer NOT NULL,
	"topic" text NOT NULL,
	"reveal" text NOT NULL,
	"prompt" text NOT NULL,
	"answer" text NOT NULL,
	CONSTRAINT "valid_span" CHECK ("idea_support"."start">=0 and "idea_support"."end">"idea_support"."start")
);
--> statement-breakpoint
ALTER TABLE "ideas" DROP CONSTRAINT "aligned_blocks";--> statement-breakpoint
ALTER TABLE "catalog_manifests" ADD CONSTRAINT "catalog_manifests_edition_id_editions_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."editions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "source_segments" ADD CONSTRAINT "source_segments_edition_id_catalog_manifests_edition_id_fk" FOREIGN KEY ("edition_id") REFERENCES "public"."catalog_manifests"("edition_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_support" ADD CONSTRAINT "idea_support_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idea_support" ADD CONSTRAINT "idea_support_edition_id_ordinal_source_segments_edition_id_ordinal_fk" FOREIGN KEY ("edition_id","ordinal") REFERENCES "public"."source_segments"("edition_id","ordinal") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "source_segments_edition_id_id_index" ON "source_segments" USING btree ("edition_id","id");--> statement-breakpoint
CREATE INDEX "idea_support_topic_index" ON "idea_support" USING btree ("topic");--> statement-breakpoint
ALTER TABLE "ideas" ADD CONSTRAINT "aligned_blocks" CHECK (jsonb_array_length("ideas"."paragraphs")>0 and jsonb_array_length("ideas"."paragraphs_hi") in (0,jsonb_array_length("ideas"."paragraphs")));