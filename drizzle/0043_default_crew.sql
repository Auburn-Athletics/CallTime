-- A migration runs while the site starts up. If it can't lock the table quickly (or its server is paused
-- part way), give up and roll back instead of holding the table and stalling every page behind it.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
-- How many of a position a show type starts with when it's added (Jake, 2026-10-21). Seeded from the old rule:
-- four utilities, five cameras, one of everything else.
ALTER TABLE "positions" ADD COLUMN "default_count" integer;--> statement-breakpoint
UPDATE "positions" SET "default_count" = CASE WHEN "name" ~* 'utility' THEN 4 WHEN "name" ~* 'camera' THEN 5 ELSE 1 END;
