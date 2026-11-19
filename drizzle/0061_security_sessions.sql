-- Security review (2026-11-18): sessions, sign-in and email.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
-- Every sign-in carries this number; raising it signs the person out everywhere (src/lib/session-token.ts).
ALTER TABLE "people" ADD COLUMN "session_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- The Microsoft account (its object id, "oid") a person signs in with, stored on their first Microsoft sign-in.
ALTER TABLE "people" ADD COLUMN "microsoft_oid" text;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_microsoft_oid_unique" UNIQUE("microsoft_oid");--> statement-breakpoint
-- One email, one person: sign-in finds people by email, so two people sharing one could sign in as each other.
-- Stop here, naming them, rather than change anyone's email without asking.
DO $$
DECLARE dups text;
BEGIN
  SELECT string_agg(format('%s (people %s)', e, ids), '; ') INTO dups FROM (
    SELECT lower("email") AS e, string_agg("id"::text, ', ' ORDER BY "id") AS ids
    FROM "people" WHERE "email" IS NOT NULL AND "removed_at" IS NULL
    GROUP BY lower("email") HAVING count(*) > 1
  ) d;
  IF dups IS NOT NULL THEN
    RAISE EXCEPTION 'CallTime can''t start: more than one person uses the same email: %. Give each person their own email on Staff (or delete the extra profile), then deploy again.', dups;
  END IF;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX "people_email_unique" ON "people" USING btree (lower("email")) WHERE "email" IS NOT NULL AND "removed_at" IS NULL;--> statement-breakpoint
-- Disabling or deleting someone signs them out everywhere, whichever screen does it.
CREATE OR REPLACE FUNCTION "people_end_sessions"() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (OLD."active" AND NOT NEW."active") OR (OLD."removed_at" IS NULL AND NEW."removed_at" IS NOT NULL) THEN
    NEW."session_version" := OLD."session_version" + 1;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "people_end_sessions" BEFORE UPDATE OF "active", "removed_at" ON "people"
  FOR EACH ROW EXECUTE FUNCTION "people_end_sessions"();--> statement-breakpoint
-- A code emailed to a new address someone typed on their profile; the change waits until they enter it.
ALTER TABLE "login_codes" ADD COLUMN "new_email" text;--> statement-breakpoint
-- Face ID challenges, each usable once (the browser's cookie only says which one).
CREATE TABLE "passkey_challenges" (
  "id" text PRIMARY KEY NOT NULL,
  "challenge" text NOT NULL,
  "person_id" integer REFERENCES "public"."people"("id") ON DELETE cascade,
  "expires_at" timestamp NOT NULL,
  "used_at" timestamp
);--> statement-breakpoint
CREATE INDEX "passkey_challenges_expires" ON "passkey_challenges" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "passkey_challenges" ENABLE ROW LEVEL SECURITY;
