-- Leave Feedback and Request a Feature messages, so the Wednesday changes email can list them (Jake, 2026-10-21).
CREATE TABLE IF NOT EXISTS "feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"message" text NOT NULL,
	"person_id" integer REFERENCES "people"("id") ON DELETE set null,
	"sent_at" timestamp NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "feedback_sent_at_idx" ON "feedback" ("sent_at");--> statement-breakpoint
ALTER TABLE "feedback" ENABLE ROW LEVEL SECURITY;
