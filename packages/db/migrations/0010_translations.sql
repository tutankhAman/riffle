CREATE TABLE translations (
 key text PRIMARY KEY,
 book text REFERENCES private_books(id) ON DELETE CASCADE,
 edition text REFERENCES editions(id) ON DELETE CASCADE,
 content jsonb NOT NULL,
 CHECK (num_nonnulls(book,edition)=1)
);
--> statement-breakpoint
CREATE INDEX translations_book_idx ON translations(book);
--> statement-breakpoint
CREATE INDEX translations_edition_idx ON translations(edition);
