ALTER TABLE "positions" RENAME COLUMN "flat_rate_cents" TO "linear_rate_cents";--> statement-breakpoint
ALTER TABLE "person_positions" RENAME COLUMN "flat_rate_cents" TO "linear_rate_cents";--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "football_rate_cents" integer;--> statement-breakpoint
ALTER TABLE "person_positions" ADD COLUMN "football_rate_cents" integer;--> statement-breakpoint
-- Football games used the same flat rate until now, so start football at it.
UPDATE "positions" SET "football_rate_cents" = "linear_rate_cents";--> statement-breakpoint
UPDATE "person_positions" SET "football_rate_cents" = "linear_rate_cents";
