-- Season Templates (Jake, 2026-11-20): what every game of a season has in common (show types, sport, how the
-- game is named, crew call before the start, length, venue, network), so a whole season imports from a file
-- of just dates, opponents and start times, or from the sport's calendar (.ics) on the athletics site.
CREATE TABLE IF NOT EXISTS "season_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"show_type_id" integer NOT NULL REFERENCES "show_types"("id") ON DELETE cascade,
	"show_type_id2" integer REFERENCES "show_types"("id") ON DELETE set null,
	"name" text NOT NULL,
	"sport" text DEFAULT '' NOT NULL,
	"game_prefix" text DEFAULT '' NOT NULL,
	"call_before" integer DEFAULT 120 NOT NULL,
	"length" integer DEFAULT 180 NOT NULL,
	"venue" text DEFAULT '' NOT NULL,
	"outlet" text DEFAULT '' NOT NULL,
	"home_only" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "season_templates_show_type" ON "season_templates" ("show_type_id");--> statement-breakpoint
ALTER TABLE "season_templates" ENABLE ROW LEVEL SECURITY;
