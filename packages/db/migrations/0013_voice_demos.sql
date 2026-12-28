CREATE TABLE IF NOT EXISTS "voice_demos" (
 "speaker" text NOT NULL,
 "locale" text NOT NULL,
 "audio" text NOT NULL,
 PRIMARY KEY ("speaker", "locale")
);
