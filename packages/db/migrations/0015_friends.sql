-- Public reader IDs and one-use invitations are separate from account IDs.
CREATE TABLE friend_profiles (
	id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	user_id text NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
	handle text NOT NULL UNIQUE,
	invite_code uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
	offset_minutes integer NOT NULL DEFAULT 0 CONSTRAINT friend_offset CHECK (offset_minutes BETWEEN -840 AND 720),
	time boolean NOT NULL DEFAULT false,
	books boolean NOT NULL DEFAULT false,
	reminders boolean NOT NULL DEFAULT false,
	leaderboard boolean NOT NULL DEFAULT true,
	earned jsonb NOT NULL DEFAULT '[]'
);
--> statement-breakpoint
CREATE TABLE friendships (
	sender uuid NOT NULL REFERENCES friend_profiles(id) ON DELETE CASCADE,
	recipient uuid NOT NULL REFERENCES friend_profiles(id) ON DELETE CASCADE,
	accepted boolean NOT NULL DEFAULT false,
	invited boolean NOT NULL DEFAULT false,
	goal integer NOT NULL DEFAULT 0 CONSTRAINT friend_goal CHECK (goal BETWEEN 0 AND 7),
	sender_cheer text,
	recipient_cheer text,
	sender_reminder text,
	recipient_reminder text,
	PRIMARY KEY (sender, recipient),
	CONSTRAINT friend_pair CHECK (sender <> recipient)
);
--> statement-breakpoint
CREATE UNIQUE INDEX friendships_pair ON friendships (least(sender, recipient), greatest(sender, recipient));
--> statement-breakpoint
CREATE INDEX friendships_recipient ON friendships (recipient);
--> statement-breakpoint
CREATE TABLE friend_blocks (
	blocker uuid NOT NULL REFERENCES friend_profiles(id) ON DELETE CASCADE,
	blocked uuid NOT NULL REFERENCES friend_profiles(id) ON DELETE CASCADE,
	PRIMARY KEY (blocker, blocked),
	CONSTRAINT friend_block_pair CHECK (blocker <> blocked)
);
--> statement-breakpoint
CREATE INDEX friend_blocks_blocked ON friend_blocks (blocked);
--> statement-breakpoint
CREATE TABLE friend_logs (
	profile_id uuid NOT NULL REFERENCES friend_profiles(id) ON DELETE CASCADE,
	day text NOT NULL,
	minutes integer NOT NULL CONSTRAINT friend_minutes CHECK (minutes BETWEEN 1 AND 1440),
	PRIMARY KEY (profile_id, day)
);
