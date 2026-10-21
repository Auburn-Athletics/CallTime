-- How many of a position a show type starts with when it's added (Jake, 2026-10-21). Seeded from the old rule:
-- four utilities, five cameras, one of everything else.
ALTER TABLE "positions" ADD COLUMN "default_count" integer;--> statement-breakpoint
UPDATE "positions" SET "default_count" = CASE WHEN "name" ~* 'utility' THEN 4 WHEN "name" ~* 'camera' THEN 5 ELSE 1 END;
