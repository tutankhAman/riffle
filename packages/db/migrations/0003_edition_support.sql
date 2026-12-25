CREATE UNIQUE INDEX "ideas_id_edition_id_index" ON "ideas" USING btree ("id","edition_id");
--> statement-breakpoint
ALTER TABLE "idea_support" DROP CONSTRAINT "idea_support_idea_id_ideas_id_fk";
--> statement-breakpoint
ALTER TABLE "idea_support" ADD CONSTRAINT "idea_support_idea_id_edition_id_ideas_id_edition_id_fk" FOREIGN KEY ("idea_id","edition_id") REFERENCES "public"."ideas"("id","edition_id") ON DELETE no action ON UPDATE no action;
