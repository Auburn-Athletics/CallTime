-- Security review (2026-11-18): the private "My schedule" link.
-- Links are now looked up by a SHA-256 hash of the token, expire a year after they were made, and get a new
-- token whenever the person is turned off or removed. The plaintext token stays for now because emails,
-- push notifications and the Staff page build the link from it (see src/lib/schedule-link.ts).
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "schedule_token_hash" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "schedule_token_created_at" timestamp NOT NULL DEFAULT localtimestamp;--> statement-breakpoint
-- The trigger below keeps the hash and the date in step with the token on every insert and update, and gives
-- someone a new token the moment they're turned off or removed, so an old link (forwarded, in an inbox) stops working.
CREATE OR REPLACE FUNCTION "people_schedule_link"() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND ((NEW."active" IS FALSE AND OLD."active" IS TRUE) OR (NEW."removed_at" IS NOT NULL AND OLD."removed_at" IS NULL)) THEN
    NEW."schedule_token" := replace(gen_random_uuid()::text, '-', '');
  END IF;
  IF TG_OP = 'INSERT' OR NEW."schedule_token" IS DISTINCT FROM OLD."schedule_token" THEN
    NEW."schedule_token_hash" := encode(sha256(convert_to(NEW."schedule_token", 'UTF8')), 'hex');
    NEW."schedule_token_created_at" := localtimestamp;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "people_schedule_link" BEFORE INSERT OR UPDATE ON "people" FOR EACH ROW EXECUTE FUNCTION "people_schedule_link"();--> statement-breakpoint
-- Everyone already turned off or removed gets a new token now; everyone else's link keeps working, and its year starts today.
UPDATE "people" SET "schedule_token" = replace(gen_random_uuid()::text, '-', '') WHERE "active" IS FALSE OR "removed_at" IS NOT NULL;--> statement-breakpoint
UPDATE "people" SET "schedule_token_hash" = encode(sha256(convert_to("schedule_token", 'UTF8')), 'hex'), "schedule_token_created_at" = localtimestamp;--> statement-breakpoint
CREATE UNIQUE INDEX "people_schedule_token_hash" ON "people" ("schedule_token_hash");
