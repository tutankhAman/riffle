ALTER TABLE friend_profiles ADD COLUMN IF NOT EXISTS discoverable boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS friend_profiles_discoverable ON friend_profiles (id) WHERE discoverable;
