-- Birthday greetings and wishes (Jake, 2026-10-27): a push on your birthday, a Wish Happy Birthday
-- button on the Dashboard's birthday banner, and achievements for wishing coworkers happy birthday.
ALTER TYPE "public"."notify_event" ADD VALUE IF NOT EXISTS 'birthday';--> statement-breakpoint
ALTER TYPE "public"."notify_event" ADD VALUE IF NOT EXISTS 'birthday_wish';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "birthday_wishes" (
	"id" serial PRIMARY KEY NOT NULL,
	"from_person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE cascade,
	"to_person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE cascade,
	"year" integer NOT NULL,
	"wished_at" timestamp NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "birthday_wishes_once" ON "birthday_wishes" ("from_person_id","to_person_id","year");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "birthday_wishes_to" ON "birthday_wishes" ("to_person_id","year");--> statement-breakpoint
ALTER TABLE "birthday_wishes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
-- Jake's three starters: 5, 10 and 20 wishes.
INSERT INTO "achievements" ("name", "description", "badge", "rule", "count", "active", "created_at")
SELECT v.* FROM (VALUES
	('Birthday Buddy', 'Wished 5 coworkers a happy birthday.', '🎂', 'birthday_wishes', 5, true, now()::timestamp),
	('Party Starter', 'Wished 10 coworkers a happy birthday.', '🎈', 'birthday_wishes', 10, true, now()::timestamp),
	('Birthday Champion', 'Wished 20 coworkers a happy birthday.', '🥳', 'birthday_wishes', 20, true, now()::timestamp)
) AS v(name, description, badge, rule, count, active, created_at)
WHERE NOT EXISTS (SELECT 1 FROM "achievements" WHERE "rule" = 'birthday_wishes');
