-- Some installations have this flag already. Preserve consent and OCR review status.
ALTER TABLE private_books ADD COLUMN IF NOT EXISTS auto_cards boolean NOT NULL DEFAULT false;
--> statement-breakpoint
-- An explicit opt-out must survive reconnecting the weekly service.
ALTER TABLE weekly_choices ALTER COLUMN next_at DROP NOT NULL;
