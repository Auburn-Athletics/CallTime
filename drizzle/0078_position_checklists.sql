-- Position Checklists (Jake, 2026-12-08): a checklist per position, uploaded as a PDF or Word file, that the person on the
-- shift can tick off. Auburn only: it stays hidden until an administrator turns on Admin settings › Position Checklists.
CREATE TABLE IF NOT EXISTS "position_checklists" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id"),
	"position_id" integer NOT NULL REFERENCES "positions"("id") ON DELETE cascade,
	"variant" text DEFAULT 'any' NOT NULL,
	"title" text NOT NULL,
	"source_name" text DEFAULT '' NOT NULL,
	"sections" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by_id" integer REFERENCES "people"("id") ON DELETE set null
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "position_checklists_key" ON "position_checklists" ("position_id", "variant");--> statement-breakpoint
ALTER TABLE "position_checklists" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "checklist_progress" (
	"id" serial PRIMARY KEY NOT NULL,
	"shift_id" integer NOT NULL REFERENCES "shifts"("id") ON DELETE cascade,
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE cascade,
	"item_key" text NOT NULL,
	"note" text,
	"checked_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "checklist_progress_key" UNIQUE("shift_id", "person_id", "item_key")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "checklist_progress_checked" ON "checklist_progress" ("checked_at");--> statement-breakpoint
ALTER TABLE "checklist_progress" ENABLE ROW LEVEL SECURITY;
