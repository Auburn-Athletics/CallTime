-- Shift Details (Jake, 2026-10-30): where to start, whether a pass is needed and the dress code,
-- set per show type in Admin settings › Shift Details, with an optional sport that overrides it.
CREATE TABLE IF NOT EXISTS "shift_detail_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"show_type_id" integer NOT NULL REFERENCES "show_types"("id") ON DELETE cascade,
	"sport" text DEFAULT '' NOT NULL,
	"start_at" text DEFAULT '' NOT NULL,
	"pass" text DEFAULT '' NOT NULL,
	"pass_note" text DEFAULT '' NOT NULL,
	"dress_code" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "shift_detail_templates_key" ON "shift_detail_templates" ("show_type_id", lower("sport"));--> statement-breakpoint
ALTER TABLE "shift_detail_templates" ENABLE ROW LEVEL SECURITY;
