-- Jake, 2026-10-13: remove Technical Director and Equipment Set-Up. The 2026-27
-- rate card calls the technical director "TD", so anything already on
-- Technical Director (shifts, clock-ins, show types, approvals) moves to TD
-- first. Equipment Set-Up is deleted only if no shift uses it.
CREATE TEMP TABLE "td_merge" AS
  SELECT old."id" AS "old_id", td."id" AS "new_id"
  FROM "positions" old, "positions" td
  WHERE lower(regexp_replace(old."name", '[^a-zA-Z0-9]', '', 'g')) = 'technicaldirector'
  AND lower(td."name") = 'td';--> statement-breakpoint
UPDATE "shifts" s SET "position_id" = m."new_id" FROM "td_merge" m WHERE s."position_id" = m."old_id";--> statement-breakpoint
UPDATE "time_punches" t SET "position_id" = m."new_id" FROM "td_merge" m WHERE t."position_id" = m."old_id";--> statement-breakpoint
INSERT INTO "show_type_positions" ("show_type_id", "position_id", "count")
  SELECT stp."show_type_id", m."new_id", stp."count" FROM "show_type_positions" stp JOIN "td_merge" m ON stp."position_id" = m."old_id"
  ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "person_positions" ("person_id", "position_id", "hourly_rate_cents", "vb_rate_cents", "linear_rate_cents", "football_rate_cents")
  SELECT pp."person_id", m."new_id", td."hourly_rate_cents", td."vb_rate_cents", td."linear_rate_cents", td."football_rate_cents"
  FROM "person_positions" pp JOIN "td_merge" m ON pp."position_id" = m."old_id" JOIN "positions" td ON td."id" = m."new_id"
  ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "scheduler_positions" ("person_id", "position_id")
  SELECT sp."person_id", m."new_id" FROM "scheduler_positions" sp JOIN "td_merge" m ON sp."position_id" = m."old_id"
  ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM "positions" p USING "td_merge" m WHERE p."id" = m."old_id";--> statement-breakpoint
DROP TABLE "td_merge";--> statement-breakpoint
DELETE FROM "positions" p
  WHERE lower(regexp_replace(p."name", '[^a-zA-Z0-9]', '', 'g')) = 'equipmentsetup'
  AND NOT EXISTS (SELECT 1 FROM "shifts" s WHERE s."position_id" = p."id");
