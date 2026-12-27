-- Short-lived one-use reservations. No book, provider URL, audio or chat content.
CREATE TABLE "pico_minutes" (
 "token" text PRIMARY KEY,
 "user_id" text REFERENCES "users"("id") ON DELETE CASCADE,
 "due" timestamptz NOT NULL
);
--> statement-breakpoint
CREATE INDEX "pico_minutes_due" ON "pico_minutes" ("due");
