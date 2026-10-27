-- Hardening (Jake, 2026-10-25): an error log admins can read, shared rate-limit counters, and
-- database rules so a double tap can't file the same pickup or swap request twice.
CREATE TABLE IF NOT EXISTS "error_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp NOT NULL,
	"source" text NOT NULL,
	"path" text,
	"message" text NOT NULL,
	"digest" text,
	"person_id" integer REFERENCES "people"("id") ON DELETE set null
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "error_log_at" ON "error_log" ("at");--> statement-breakpoint
ALTER TABLE "error_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"hits" integer NOT NULL
);--> statement-breakpoint
ALTER TABLE "rate_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Doubles already saved are turned down (pickups) or cancelled (swaps), keeping the first one.
UPDATE "pickup_requests" p SET "status" = 'denied', "decided_at" = now() WHERE p."status" = 'pending' AND EXISTS (
	SELECT 1 FROM "pickup_requests" q WHERE q."status" = 'pending' AND q."id" < p."id" AND q."person_id" = p."person_id"
	AND q."event_id" = p."event_id" AND q."position_id" = p."position_id" AND q."shift_id" IS NOT DISTINCT FROM p."shift_id"
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pickup_requests_one_pending" ON "pickup_requests" ("person_id", "event_id", "position_id", coalesce("shift_id", 0)) WHERE "status" = 'pending';--> statement-breakpoint
UPDATE "shift_swaps" s SET "status" = 'cancelled' WHERE s."status" IN ('asked', 'accepted') AND EXISTS (
	SELECT 1 FROM "shift_swaps" t WHERE t."status" IN ('asked', 'accepted') AND t."id" < s."id"
	AND t."from_shift_id" = s."from_shift_id" AND t."to_shift_id" = s."to_shift_id"
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "shift_swaps_one_open" ON "shift_swaps" ("from_shift_id", "to_shift_id") WHERE "status" IN ('asked', 'accepted');
