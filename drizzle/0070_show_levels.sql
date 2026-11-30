-- Show Levels (Jake, 2026-11-26): a linear show is Level 1, 2 or 3, and each level takes positions away from its crew
-- (set per show type on Staff › Show Types, saved in app_settings "showLevels"). The game keeps the level it was
-- given, so changing it later knows which positions to put back. Empty for games with no level.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "show_level" smallint;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_show_level" CHECK ("show_level" IS NULL OR "show_level" BETWEEN 1 AND 5);
