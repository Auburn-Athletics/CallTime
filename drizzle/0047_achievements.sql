-- Achievements (Jake, 2026-10-26): badges administrators make for their staff, given by hand or unlocked
-- automatically (shifts worked, availability in on time, a first shift at a new position).
ALTER TYPE "public"."notify_event" ADD VALUE IF NOT EXISTS 'achievement';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "achievements" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"badge" text DEFAULT '🏆' NOT NULL,
	"rule" text DEFAULT 'manual' NOT NULL,
	"count" integer,
	"period" text,
	"show_type_id" integer REFERENCES "show_types"("id") ON DELETE set null,
	"position_id" integer REFERENCES "positions"("id") ON DELETE set null,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp NOT NULL
);--> statement-breakpoint
ALTER TABLE "achievements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "person_achievements" (
	"id" serial PRIMARY KEY NOT NULL,
	"achievement_id" integer NOT NULL REFERENCES "achievements"("id") ON DELETE cascade,
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE cascade,
	"ref" text DEFAULT '' NOT NULL,
	"detail" text,
	"awarded_at" timestamp NOT NULL,
	"awarded_by_id" integer REFERENCES "people"("id") ON DELETE set null,
	"note" text
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "person_achievements_once" ON "person_achievements" ("achievement_id","person_id","ref");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "person_achievements_person" ON "person_achievements" ("person_id");--> statement-breakpoint
ALTER TABLE "person_achievements" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Jake's three examples, off until an administrator turns them on.
INSERT INTO "achievements" ("name", "description", "badge", "rule", "count", "period", "show_type_id", "active", "created_at")
SELECT * FROM (VALUES
	('Season Regular', 'Worked 20 shifts this school year.', '🎬', 'shifts', 20, 'school_year', NULL::integer, false, now()::timestamp),
	('Always On Time', 'Turned in availability on time 3 months in a row.', '📅', 'availability', 3, NULL, NULL::integer, false, now()::timestamp),
	('New Seat', 'Worked a first linear shift at a new position.', '🎧', 'first_position', NULL, NULL,
		(SELECT "id" FROM "show_types" WHERE "name" ILIKE '%linear%' ORDER BY "id" LIMIT 1), false, now()::timestamp)
) AS v
WHERE NOT EXISTS (SELECT 1 FROM "achievements");
