-- Nov 27 list (Jake, 2026-11-30): a Notifications inbox in the app marks what someone has read, and Add Game
-- keeps the opponent and whether it's a home or away game as their own fields instead of only in the title.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "read_at" timestamp;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "opponent" varchar(80);--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "home_away" varchar(4);
