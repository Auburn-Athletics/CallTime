ALTER TABLE "show_types" ADD COLUMN "own_units" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Jake, 2026-10-19: Auburn needs a WEP-AV show type with its own units in Pay Period, and a
-- Student Leadership Team position. Only on a real department's database (it has people and
-- isn't the demo); the demo gets "Special events" with its own units from the sample data.
INSERT INTO "show_types" ("name", "color", "sort_order", "own_units")
  SELECT 'WEP-AV', 'teal', coalesce((SELECT max("sort_order") + 1 FROM "show_types"), 0), true
  WHERE EXISTS (SELECT 1 FROM "people") AND NOT EXISTS (SELECT 1 FROM "app_settings" WHERE "key" = 'demoSeededOn')
    AND NOT EXISTS (SELECT 1 FROM "show_types" WHERE lower(regexp_replace("name", '[^a-zA-Z0-9]', '', 'g')) = 'wepav');--> statement-breakpoint
UPDATE "show_types" SET "own_units" = true WHERE lower(regexp_replace("name", '[^a-zA-Z0-9]', '', 'g')) = 'wepav';--> statement-breakpoint
INSERT INTO "positions" ("name", "sort_order")
  SELECT 'Student Leadership Team', coalesce((SELECT max("sort_order") + 1 FROM "positions"), 0)
  WHERE EXISTS (SELECT 1 FROM "people") AND NOT EXISTS (SELECT 1 FROM "app_settings" WHERE "key" = 'demoSeededOn')
    AND NOT EXISTS (SELECT 1 FROM "positions" WHERE lower(regexp_replace("name", '[^a-zA-Z0-9]', '', 'g')) = 'studentleadershipteam');
