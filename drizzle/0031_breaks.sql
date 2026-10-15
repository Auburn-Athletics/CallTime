ALTER TABLE "time_punches" ADD COLUMN "break_seconds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "time_punches" ADD COLUMN "break_started_at" timestamp;