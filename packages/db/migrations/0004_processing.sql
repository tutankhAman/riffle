CREATE TABLE "processing_jobs" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"edition_id" text NOT NULL,
	"input" text NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease" text,
	"available" timestamp with time zone DEFAULT now() NOT NULL,
	"output" text,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_lease" CHECK (("processing_jobs"."status"='running')=("processing_jobs"."lease" is not null))
);
--> statement-breakpoint
CREATE TABLE "processing_outbox" (
	"id" text PRIMARY KEY NOT NULL,
	"due" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "synthesis_calls" (
	"id" text PRIMARY KEY NOT NULL,
	"job_id" text NOT NULL,
	"idea_id" text NOT NULL,
	"locale" text NOT NULL,
	"provider" text NOT NULL,
	"characters" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "processing_outbox" ADD CONSTRAINT "processing_outbox_id_processing_jobs_id_fk" FOREIGN KEY ("id") REFERENCES "public"."processing_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "synthesis_calls" ADD CONSTRAINT "synthesis_calls_job_id_processing_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."processing_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "synthesis_calls" ADD CONSTRAINT "synthesis_calls_idea_id_ideas_id_fk" FOREIGN KEY ("idea_id") REFERENCES "public"."ideas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "processing_jobs_status_available_index" ON "processing_jobs" USING btree ("status","available");--> statement-breakpoint
CREATE INDEX "processing_jobs_edition_id_index" ON "processing_jobs" USING btree ("edition_id");--> statement-breakpoint
CREATE INDEX "processing_outbox_due_index" ON "processing_outbox" USING btree ("due");