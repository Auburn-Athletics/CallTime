CREATE TABLE "shift_releases" (
	"id" serial PRIMARY KEY NOT NULL,
	"person_id" integer NOT NULL,
	"shift_id" integer,
	"event_id" integer,
	"label" text NOT NULL,
	"note" text,
	"released_at" timestamp NOT NULL,
	"outcome" text,
	"picked_up_by_id" integer,
	"ended_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "shift_releases" ADD CONSTRAINT "shift_releases_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_releases" ADD CONSTRAINT "shift_releases_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_releases" ADD CONSTRAINT "shift_releases_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_releases" ADD CONSTRAINT "shift_releases_picked_up_by_id_people_id_fk" FOREIGN KEY ("picked_up_by_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shift_releases_person" ON "shift_releases" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "shift_releases_at" ON "shift_releases" USING btree ("released_at");--> statement-breakpoint
-- Earlier releases, from the activity log ("released <game, position, time> (note: ...); N people told.").
INSERT INTO "shift_releases" ("person_id", "event_id", "label", "note", "released_at")
  SELECT a."person_id", e."id",
    regexp_replace(regexp_replace(a."summary", '^released ', ''), '( \(note: .*\))?; \d+ (person|people) told\.$', ''),
    substring(a."summary" from '\(note: (.*)\); \d+ (?:person|people) told\.$'),
    a."at"
  FROM "audit_log" a
  JOIN "people" p ON p."id" = a."person_id"
  LEFT JOIN "events" e ON e."id" = a."event_id"
  WHERE a."action" = 'shift.released';--> statement-breakpoint
-- Ones picked up: the pickup entry names the released shift ("... picked up X's released shift: <label>.").
UPDATE "shift_releases" r SET "outcome" = 'picked_up', "picked_up_by_id" = a."person_id", "ended_at" = a."at"
  FROM "audit_log" a
  WHERE a."action" = 'shift.picked_up' AND a."at" >= r."released_at" AND a."summary" LIKE '%released shift: ' || r."label" || '.';--> statement-breakpoint
-- Ones taken back: the next take-back by the same person on the same game.
UPDATE "shift_releases" r SET "outcome" = 'taken_back', "ended_at" = a."at"
  FROM "audit_log" a
  WHERE r."outcome" IS NULL AND a."action" = 'shift.taken_back' AND a."person_id" = r."person_id" AND a."event_id" = r."event_id" AND a."at" >= r."released_at";--> statement-breakpoint
-- Shifts released right now.
UPDATE "shift_releases" r SET "shift_id" = s."id"
  FROM "shifts" s
  WHERE r."outcome" IS NULL AND s."event_id" = r."event_id" AND s."released_by_id" = r."person_id" AND s."person_id" = r."person_id" AND s."released_at" IS NOT NULL;
