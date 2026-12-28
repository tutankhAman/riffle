UPDATE private_books SET stage = 'ready'
WHERE stage = 'review' AND jsonb_array_length(blocks) > 0;
--> statement-breakpoint
ALTER TABLE private_books ADD COLUMN auto_cards boolean NOT NULL DEFAULT false;
