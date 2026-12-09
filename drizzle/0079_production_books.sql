-- Production Books (Jake, 2026-12-09): what crew need from a game's production book (.xlsx), read once at upload. The file
-- itself isn't kept. Auburn only: hidden until an administrator turns on Admin settings › Production Books.
CREATE TABLE IF NOT EXISTS "production_books" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id"),
	"event_id" integer NOT NULL REFERENCES "events"("id") ON DELETE cascade,
	"away_team" text NOT NULL,
	"sport" text DEFAULT '' NOT NULL,
	"source_name" text DEFAULT '' NOT NULL,
	"data" text NOT NULL,
	"uploaded_at" timestamp DEFAULT now() NOT NULL,
	"uploaded_by_id" integer REFERENCES "people"("id") ON DELETE set null
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "production_books_event" ON "production_books" ("event_id");--> statement-breakpoint
ALTER TABLE "production_books" ENABLE ROW LEVEL SECURITY;
