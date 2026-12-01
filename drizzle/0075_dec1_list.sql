-- Dec 1 list (Jake).
-- Cancel Leave: employees can take back a pending or approved leave request. The request keeps its row, marked
-- cancelled, so the history still shows it.
ALTER TYPE "public"."leave_status" ADD VALUE IF NOT EXISTS 'cancelled';--> statement-breakpoint
-- Delete Schedule's Undo: a copy of what a delete removed, so it can be taken back once, within a day.
CREATE TABLE IF NOT EXISTS "deleted_schedules" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id"),
	"created_at" timestamp NOT NULL,
	"what" varchar(10) NOT NULL,
	"payload" jsonb NOT NULL,
	"restored_at" timestamp
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "deleted_schedules_open" ON "deleted_schedules" ("department_id", "restored_at");--> statement-breakpoint
ALTER TABLE "deleted_schedules" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Notifications link to their item.
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "path" text;
