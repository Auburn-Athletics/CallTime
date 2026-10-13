ALTER TABLE "people" ADD COLUMN "schedule_token" text DEFAULT replace(gen_random_uuid()::text, '-', '') NOT NULL;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "seen_at" timestamp;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_schedule_token_unique" UNIQUE("schedule_token");