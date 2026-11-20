-- Private staff notes (Jake, 2026-11-20): schedulers and administrators keep notes about each person on
-- Staff › Employees. Employees never see them, so they get their own table rather than a column on people.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
CREATE TABLE "staff_notes" (
  "id" serial PRIMARY KEY NOT NULL,
  "department_id" integer DEFAULT 1 NOT NULL REFERENCES "public"."departments"("id"),
  "person_id" integer NOT NULL REFERENCES "public"."people"("id") ON DELETE cascade,
  "body" text NOT NULL,
  "updated_by_id" integer REFERENCES "public"."people"("id") ON DELETE set null,
  "updated_by_name" text,
  "updated_at" timestamp NOT NULL,
  CONSTRAINT "staff_notes_department_person_unique" UNIQUE("department_id", "person_id")
);--> statement-breakpoint
-- Like every CallTime table: Supabase's web API can't read or change it (the app owns the table, so RLS doesn't
-- stop it). Where Supabase's API roles exist, they also lose every grant on it, so the notes stay closed even if a
-- policy is ever added by mistake.
ALTER TABLE "staff_notes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN REVOKE ALL ON "staff_notes" FROM anon; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN REVOKE ALL ON "staff_notes" FROM authenticated; END IF;
END $$;--> statement-breakpoint
-- The "Scheduler notes" box on Edit details moves here: each person's note goes to their first department,
-- and the old column is emptied so the note isn't kept in two places (the column is dropped in a later release).
INSERT INTO "staff_notes" ("department_id", "person_id", "body", "updated_at")
SELECT coalesce((SELECT min("department_id") FROM "department_members" m WHERE m."person_id" = p."id"), 1), p."id", btrim(p."notes"), now()::timestamp
FROM "people" p WHERE p."notes" IS NOT NULL AND btrim(p."notes") <> '' AND p."removed_at" IS NULL;--> statement-breakpoint
UPDATE "people" SET "notes" = NULL WHERE "notes" IS NOT NULL;
