-- Show Formats (Jake, 2026-11-26): a smaller named crew a show type can use instead of its usual positions, e.g.
-- PCR-C on digital baseball and softball (Director, 2 Cameras, EIC, Bug Op). Set per show type on Staff › Show Types,
-- saved in app_settings "showFormats". The game keeps the format's name so the game page can show it. Empty for the usual crew.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "show_format" varchar(30);
