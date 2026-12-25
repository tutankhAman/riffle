CREATE TABLE "private_books" (
 "id" text PRIMARY KEY NOT NULL,
 "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
 "title" text NOT NULL,
 "format" text NOT NULL,
 "digest" text NOT NULL,
 "original" text NOT NULL,
 "stage" text NOT NULL,
 "blocks" jsonb,
 "updated" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "private_books_user_id_digest_index" ON "private_books" ("user_id","digest");
--> statement-breakpoint
CREATE TABLE "private_recordings" (
 "key" text PRIMARY KEY NOT NULL,
 "book" text NOT NULL REFERENCES "private_books"("id") ON DELETE CASCADE,
 "audio" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "private_recordings_book_index" ON "private_recordings" ("book");
