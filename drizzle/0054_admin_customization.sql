-- Admin customization, round 3 (Jake, 2026-11-01).
-- Employee types: their own pay, weekly hour limit and Kronos ID, instead of always following "works like".
ALTER TABLE "employee_types" ADD COLUMN IF NOT EXISTS "paid" boolean;--> statement-breakpoint
ALTER TABLE "employee_types" ADD COLUMN IF NOT EXISTS "hour_limit" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "employee_types" ADD COLUMN IF NOT EXISTS "kronos_id" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- A Training checkbox on show types, and Only Some Games on positions, in place of guessing from the name.
ALTER TABLE "show_types" ADD COLUMN IF NOT EXISTS "is_training" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "show_types" SET "is_training" = true WHERE "name" ~* 'train';--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN IF NOT EXISTS "some_games" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "positions" SET "some_games" = true WHERE "name" ~* 'observ';--> statement-breakpoint
-- Shift Details for one game, over the show type's templates.
CREATE TABLE IF NOT EXISTS "event_shift_details" (
	"event_id" integer PRIMARY KEY NOT NULL REFERENCES "events"("id") ON DELETE cascade,
	"start_at" text DEFAULT '' NOT NULL,
	"pass" text DEFAULT '' NOT NULL,
	"pass_note" text DEFAULT '' NOT NULL,
	"dress_code" text DEFAULT '' NOT NULL
);--> statement-breakpoint
ALTER TABLE "event_shift_details" ENABLE ROW LEVEL SECURITY;
