-- Ready to Publish (Nov 30 list, Jake): a scheduler who has finished a stretch of schedule asks an administrator
-- to publish what only they may publish (games). The request waits under Requests until it's published or dismissed.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "publish_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id"),
	"requester_id" integer NOT NULL REFERENCES "people"("id") ON DELETE cascade,
	"from_day" varchar(10) NOT NULL,
	"to_day" varchar(10) NOT NULL,
	"note" text,
	"created_at" timestamp NOT NULL,
	"done_at" timestamp
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "publish_requests_open" ON "publish_requests" ("department_id", "done_at");--> statement-breakpoint
ALTER TABLE "publish_requests" ENABLE ROW LEVEL SECURITY;
