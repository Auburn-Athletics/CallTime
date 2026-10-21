-- A migration runs while the site starts up. If it can't lock the table quickly (or its server is paused
-- part way), give up and roll back instead of holding the table and stalling every page behind it.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
-- Who a poll asks (Jake, 2026-10-21): empty is every employee, otherwise the people who work these positions.
ALTER TABLE "polls" ADD COLUMN IF NOT EXISTS "position_ids" integer[];
