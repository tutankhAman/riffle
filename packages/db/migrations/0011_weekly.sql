-- An opt-in owns at most one weekly job. Opting out removes the whole row.
CREATE TABLE "weekly_choices" (
	"user_id" text PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE,
	"offset_minutes" integer NOT NULL CHECK ("offset_minutes" BETWEEN -840 AND 720),
	"next_at" timestamptz NOT NULL DEFAULT now(),
	"week" text,
	"job" text UNIQUE,
	"expires" timestamptz,
	"candidates" jsonb,
	"choice" jsonb
);
--> statement-breakpoint
CREATE INDEX "weekly_choices_next_at" ON "weekly_choices" ("next_at");
