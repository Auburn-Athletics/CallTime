-- Running Late and Quiet Hours (Jake, 2026-11-17).
-- Running Late: on game day a crew member can say they're running late and by how much.
-- The Game Day Board shows it instead of "missing", and administrators are told.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
ALTER TYPE "public"."notify_event" ADD VALUE IF NOT EXISTS 'running_late';--> statement-breakpoint
-- Quiet Hours (Jake, 2026-11-17): no push overnight, set on Profile › Notifications.
ALTER TABLE "people" ADD COLUMN "quiet_from" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "quiet_to" text;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "running_late_minutes" integer;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "running_late_at" timestamp;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_running_late_minutes" CHECK ("running_late_minutes" IS NULL OR "running_late_minutes" BETWEEN 1 AND 180);--> statement-breakpoint
-- A note belongs to the person who made it: giving the shift to someone else clears it, as with attendance.
CREATE OR REPLACE FUNCTION "shifts_clear_attendance"() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW."person_id" IS DISTINCT FROM OLD."person_id" THEN
    NEW."attendance" := NULL; NEW."attendance_note" := NULL; NEW."attendance_at" := NULL; NEW."attendance_by_id" := NULL;
    NEW."running_late_minutes" := NULL; NEW."running_late_at" := NULL;
  END IF;
  RETURN NEW;
END $$;
