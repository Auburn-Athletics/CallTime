-- Work History (Jake, 2026-11-23): shifts people worked before CallTime, imported from Humanity's export, so each
-- person's work history is complete. Its own table, apart from shifts, so imported shifts never reach the Schedule,
-- Payroll, Kronos, the Time Clock, tardies or notifications.
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "work_history" (
  "id" serial PRIMARY KEY NOT NULL,
  "department_id" integer DEFAULT 1 NOT NULL REFERENCES "public"."departments"("id"),
  "person_id" integer NOT NULL REFERENCES "public"."people"("id") ON DELETE cascade,
  "day" date NOT NULL,
  "starts_at" timestamp,
  "ends_at" timestamp,
  "minutes" integer NOT NULL,
  "position_name" text DEFAULT '' NOT NULL,
  "position_id" integer REFERENCES "public"."positions"("id") ON DELETE set null,
  "show_type_name" text DEFAULT '' NOT NULL,
  "show_type_id" integer REFERENCES "public"."show_types"("id") ON DELETE set null,
  "title" text DEFAULT '' NOT NULL,
  "location" text DEFAULT '' NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "source" text DEFAULT 'Humanity' NOT NULL,
  "batch" text NOT NULL,
  "dedupe_key" text NOT NULL,
  "imported_at" timestamp NOT NULL,
  "imported_by_id" integer REFERENCES "public"."people"("id") ON DELETE set null,
  CONSTRAINT "work_history_person_shift" UNIQUE("department_id", "person_id", "dedupe_key")
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "work_history_person_day" ON "work_history" ("person_id", "day");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "work_history_batch" ON "work_history" ("batch");--> statement-breakpoint
-- Like every CallTime table: closed to Supabase's web API (see 0065).
ALTER TABLE "work_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON "work_history" FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON "work_history" FROM authenticated; END IF;
END $$;
