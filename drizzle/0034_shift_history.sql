CREATE TABLE "shift_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"shift_id" integer NOT NULL,
	"event_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	"kind" text NOT NULL,
	"person_id" integer,
	"other_person_id" integer,
	"detail" text,
	"at" timestamp
);
--> statement-breakpoint
CREATE INDEX "shift_history_event" ON "shift_history" USING btree ("event_id","position_id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "shift_history_log"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  t timestamp := now() AT TIME ZONE coalesce((SELECT nullif("value", '') FROM "app_settings" WHERE "key" = 'timeZone'), 'America/Chicago');
  s "shifts" := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'deleted', OLD.person_id, t);
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "detail", "at") VALUES (s.id, s.event_id, s.position_id, 'created', NEW.starts_at::text || '|' || NEW.ends_at::text, t);
    IF NEW.person_id IS NOT NULL THEN
      INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'assigned', NEW.person_id, t);
    END IF;
    IF NEW.pickup THEN
      INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "at") VALUES (s.id, s.event_id, s.position_id, 'posted_open', t);
    END IF;
    IF NEW.published_at IS NOT NULL THEN
      INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'published', NEW.person_id, t);
    END IF;
    IF NEW.seen_at IS NOT NULL THEN
      INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'seen', NEW.person_id, t);
    END IF;
    RETURN NEW;
  END IF;
  -- UPDATE
  IF NEW.person_id IS DISTINCT FROM OLD.person_id THEN
    IF OLD.released_at IS NOT NULL AND NEW.released_at IS NULL AND NEW.person_id IS NOT NULL THEN
      INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "other_person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'picked_up', NEW.person_id, OLD.person_id, t);
    ELSE
      IF OLD.person_id IS NOT NULL THEN
        INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'removed', OLD.person_id, t);
      END IF;
      IF NEW.person_id IS NOT NULL THEN
        INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'assigned', NEW.person_id, t);
      END IF;
    END IF;
  ELSIF OLD.released_at IS NOT NULL AND NEW.released_at IS NULL THEN
    INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'taken_back', NEW.person_id, t);
  END IF;
  IF NEW.released_at IS NOT NULL AND NEW.released_at IS DISTINCT FROM OLD.released_at THEN
    INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "detail", "at")
      VALUES (s.id, s.event_id, s.position_id, 'released', coalesce(NEW.released_by_id, NEW.person_id), NEW.release_note, t);
  END IF;
  IF NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.ends_at IS DISTINCT FROM OLD.ends_at THEN
    INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "detail", "at") VALUES (s.id, s.event_id, s.position_id, 'times', NEW.starts_at::text || '|' || NEW.ends_at::text, t);
  END IF;
  IF NEW.pickup AND NOT OLD.pickup THEN
    INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "at") VALUES (s.id, s.event_id, s.position_id, 'posted_open', t);
  END IF;
  IF NEW.published_at IS NOT NULL AND NEW.published_at IS DISTINCT FROM OLD.published_at THEN
    INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'published', NEW.person_id, t);
  END IF;
  IF NEW.seen_at IS NOT NULL AND OLD.seen_at IS NULL THEN
    INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at") VALUES (s.id, s.event_id, s.position_id, 'seen', NEW.person_id, t);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "shifts_history" AFTER INSERT OR UPDATE OR DELETE ON "shifts" FOR EACH ROW EXECUTE FUNCTION "shift_history_log"();
--> statement-breakpoint
-- What was already true when history began: who is on each shift (no time), when it was published and seen.
INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at")
  SELECT "id", "event_id", "position_id", 'assigned', "person_id", NULL FROM "shifts" WHERE "person_id" IS NOT NULL;
--> statement-breakpoint
INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at")
  SELECT "id", "event_id", "position_id", 'published', "person_id", "published_at" FROM "shifts" WHERE "published_at" IS NOT NULL;
--> statement-breakpoint
INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "at")
  SELECT "id", "event_id", "position_id", 'seen', "person_id", "seen_at" FROM "shifts" WHERE "seen_at" IS NOT NULL;
--> statement-breakpoint
-- Releases already logged, with how they ended.
INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "detail", "at")
  SELECT r."shift_id", s."event_id", s."position_id", 'released', r."person_id", r."note", r."released_at"
  FROM "shift_releases" r JOIN "shifts" s ON s."id" = r."shift_id";
--> statement-breakpoint
INSERT INTO "shift_history" ("shift_id", "event_id", "position_id", "kind", "person_id", "other_person_id", "at")
  SELECT r."shift_id", s."event_id", s."position_id", CASE WHEN r."outcome" = 'picked_up' THEN 'picked_up' ELSE 'taken_back' END,
    CASE WHEN r."outcome" = 'picked_up' THEN r."picked_up_by_id" ELSE r."person_id" END,
    CASE WHEN r."outcome" = 'picked_up' THEN r."person_id" END, r."ended_at"
  FROM "shift_releases" r JOIN "shifts" s ON s."id" = r."shift_id" WHERE r."outcome" IN ('picked_up', 'taken_back');
