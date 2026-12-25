CREATE TABLE "feed_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"start" text NOT NULL,
	"user_id" text,
	"guest" text,
	"edition_id" text,
	"pages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"balance" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "feed_sessions_start_unique" UNIQUE("start"),
	CONSTRAINT "feed_owner" CHECK (("feed_sessions"."user_id" is null)<>("feed_sessions"."guest" is null))
);
--> statement-breakpoint
ALTER TABLE "feed_sessions" ADD CONSTRAINT "feed_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feed_sessions_expires_at_index" ON "feed_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "feed_sessions_user_id_index" ON "feed_sessions" USING btree ("user_id");