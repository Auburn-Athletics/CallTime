-- Synced calendar feed (Jake, 2026-11-20): each person gets their own private calendar link, separate from the
-- My schedule link. It doesn't expire after a year (calendar apps fetch it in the background, so a link that quietly
-- stopped working would leave stale shifts on phones), and resetting the My schedule link no longer breaks it.
-- Looked up by the SHA-256 of its token; the token itself is kept encrypted (src/lib/secret-box.ts) so the
-- Profile page can show it again. Both are empty until the person first needs the link.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "calendar_token" text;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "calendar_token_hash" text;--> statement-breakpoint
CREATE UNIQUE INDEX "people_calendar_token_hash" ON "people" ("calendar_token_hash");--> statement-breakpoint
-- Turning someone off or removing them ends their calendar link straight away, like the My schedule link (0062).
CREATE OR REPLACE FUNCTION "people_calendar_feed"() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW."active" IS FALSE AND OLD."active" IS TRUE) OR (NEW."removed_at" IS NOT NULL AND OLD."removed_at" IS NULL) THEN
    NEW."calendar_token" := NULL;
    NEW."calendar_token_hash" := NULL;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "people_calendar_feed" BEFORE UPDATE ON "people" FOR EACH ROW EXECUTE FUNCTION "people_calendar_feed"();
