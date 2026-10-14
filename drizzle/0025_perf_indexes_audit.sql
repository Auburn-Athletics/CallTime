ALTER TYPE "public"."notify_event" ADD VALUE 'clockout';--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"at" timestamp NOT NULL,
	"actor_id" integer,
	"actor_name" text,
	"action" text NOT NULL,
	"summary" text NOT NULL,
	"event_id" integer,
	"person_id" integer
);
--> statement-breakpoint
ALTER TABLE "time_punches" ADD COLUMN "reminded_at" timestamp;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_people_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_at" ON "audit_log" USING btree ("at");--> statement-breakpoint
CREATE INDEX "audit_log_event" ON "audit_log" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "audit_log_person" ON "audit_log" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "availability_slots_person" ON "availability_slots" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "events_call_time" ON "events" USING btree ("call_time");--> statement-breakpoint
CREATE INDEX "events_group" ON "events" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "leave_requests_person" ON "leave_requests" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "login_codes_person" ON "login_codes" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "notifications_person_created" ON "notifications" USING btree ("person_id","created_at");--> statement-breakpoint
CREATE INDEX "people_email_lower" ON "people" USING btree (lower("email"));--> statement-breakpoint
CREATE INDEX "shifts_event" ON "shifts" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "shifts_person_starts" ON "shifts" USING btree ("person_id","starts_at");--> statement-breakpoint
CREATE INDEX "shifts_starts" ON "shifts" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "time_punches_person_clock_in" ON "time_punches" USING btree ("person_id","clock_in");--> statement-breakpoint
CREATE INDEX "time_punches_clock_in" ON "time_punches" USING btree ("clock_in");--> statement-breakpoint
CREATE INDEX "time_punches_shift" ON "time_punches" USING btree ("shift_id");--> statement-breakpoint
-- Before the one-open-clock-in rule: anyone on the clock twice keeps their latest
-- clock-in; older open ones are closed at their own clock-in time (0 hours) with a
-- note, so an administrator sees them on Manage time sheets.
UPDATE "time_punches" SET "clock_out" = "clock_in", "notes" = trim(coalesce("notes", '') || ' (Closed automatically: this person had another clock-in open at the same time.)') WHERE "clock_out" IS NULL AND "id" NOT IN (SELECT DISTINCT ON ("person_id") "id" FROM "time_punches" WHERE "clock_out" IS NULL ORDER BY "person_id", "clock_in" DESC, "id" DESC);--> statement-breakpoint
CREATE UNIQUE INDEX "time_punches_one_open" ON "time_punches" USING btree ("person_id") WHERE "time_punches"."clock_out" is null;--> statement-breakpoint
CREATE INDEX "unavailability_day" ON "unavailability" USING btree ("day");