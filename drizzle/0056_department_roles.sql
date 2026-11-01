-- Departments, phase 2 (2026-11-01): roles come from department_members. Refresh it from people (phase 1 copied it once),
-- then keep each person's home department (their first one) in step with people.role whenever that changes, so every
-- place that adds people or changes a role keeps working. A department chosen with set_config('calltime.department_id')
-- in the same transaction wins over the first one, for adding people from a second department later.
INSERT INTO "department_members" ("department_id", "person_id", "role", "custom_role_id")
SELECT 1, "id", "role", "custom_role_id" FROM "people"
ON CONFLICT ("department_id", "person_id") DO UPDATE SET "role" = excluded."role", "custom_role_id" = excluded."custom_role_id";
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "people_home_membership"() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE home integer;
BEGIN
  home := nullif(current_setting('calltime.department_id', true), '')::integer;
  IF home IS NULL THEN SELECT min("department_id") INTO home FROM "department_members" WHERE "person_id" = NEW."id"; END IF;
  IF home IS NULL THEN SELECT min("id") INTO home FROM "departments"; END IF;
  IF home IS NULL THEN RETURN NEW; END IF;
  INSERT INTO "department_members" ("department_id", "person_id", "role", "custom_role_id")
  VALUES (home, NEW."id", NEW."role", NEW."custom_role_id")
  ON CONFLICT ("department_id", "person_id") DO UPDATE SET "role" = excluded."role", "custom_role_id" = excluded."custom_role_id";
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER "people_home_membership" AFTER INSERT OR UPDATE OF "role", "custom_role_id" ON "people"
FOR EACH ROW EXECUTE FUNCTION "people_home_membership"();
--> statement-breakpoint
-- New rows take their department from what they belong to, so every place that adds them stays right:
-- a game from its show type, a shift from its game, clocked time from its shift (else its show type or position),
-- and an activity entry about a game from the game.
CREATE OR REPLACE FUNCTION "department_from_parent"() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE parent integer;
BEGIN
  IF TG_TABLE_NAME = 'events' THEN
    SELECT "department_id" INTO parent FROM "show_types" WHERE "id" = NEW."show_type_id";
  ELSIF TG_TABLE_NAME = 'shifts' THEN
    SELECT "department_id" INTO parent FROM "events" WHERE "id" = NEW."event_id";
  ELSIF TG_TABLE_NAME = 'time_punches' THEN
    SELECT "department_id" INTO parent FROM "shifts" WHERE "id" = NEW."shift_id";
    IF parent IS NULL THEN SELECT "department_id" INTO parent FROM "show_types" WHERE "id" = NEW."show_type_id"; END IF;
    IF parent IS NULL THEN SELECT "department_id" INTO parent FROM "positions" WHERE "id" = NEW."position_id"; END IF;
  ELSIF TG_TABLE_NAME = 'audit_log' THEN
    SELECT "department_id" INTO parent FROM "events" WHERE "id" = NEW."event_id";
  END IF;
  IF parent IS NOT NULL THEN NEW."department_id" := parent; END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER "events_department" BEFORE INSERT OR UPDATE OF "show_type_id" ON "events"
FOR EACH ROW EXECUTE FUNCTION "department_from_parent"();
--> statement-breakpoint
CREATE TRIGGER "shifts_department" BEFORE INSERT OR UPDATE OF "event_id" ON "shifts"
FOR EACH ROW EXECUTE FUNCTION "department_from_parent"();
--> statement-breakpoint
CREATE TRIGGER "time_punches_department" BEFORE INSERT OR UPDATE OF "shift_id", "show_type_id", "position_id" ON "time_punches"
FOR EACH ROW EXECUTE FUNCTION "department_from_parent"();
--> statement-breakpoint
CREATE TRIGGER "audit_log_department" BEFORE INSERT ON "audit_log"
FOR EACH ROW EXECUTE FUNCTION "department_from_parent"();
