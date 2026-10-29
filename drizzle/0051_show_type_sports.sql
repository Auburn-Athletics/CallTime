-- Sports on a show type (Jake, 2026-10-29): videoboard crews differ by sport, so a show type can
-- list sports, each with the positions (and how many) a game of that sport needs.
CREATE TABLE IF NOT EXISTS "show_type_sports" (
	"id" serial PRIMARY KEY NOT NULL,
	"show_type_id" integer NOT NULL REFERENCES "show_types"("id") ON DELETE cascade,
	"name" text NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "show_type_sports_name" ON "show_type_sports" ("show_type_id", lower("name"));--> statement-breakpoint
ALTER TABLE "show_type_sports" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "show_type_sport_positions" (
	"sport_id" integer NOT NULL REFERENCES "show_type_sports"("id") ON DELETE cascade,
	"position_id" integer NOT NULL REFERENCES "positions"("id") ON DELETE cascade,
	"count" integer DEFAULT 1 NOT NULL,
	PRIMARY KEY ("sport_id","position_id")
);--> statement-breakpoint
ALTER TABLE "show_type_sport_positions" ENABLE ROW LEVEL SECURITY;
