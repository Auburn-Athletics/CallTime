ALTER TABLE "positions" ADD COLUMN "vb_rate_cents" integer;--> statement-breakpoint
ALTER TABLE "person_positions" ADD COLUMN "vb_rate_cents" integer;--> statement-breakpoint
-- Videoboard shifts paid the hourly rate until now, so start VB at it.
UPDATE "positions" SET "vb_rate_cents" = "hourly_rate_cents";--> statement-breakpoint
UPDATE "person_positions" SET "vb_rate_cents" = "hourly_rate_cents";
