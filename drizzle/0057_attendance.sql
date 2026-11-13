-- Attendance record (Jake, 2026-11-13): an administrator can mark a shift's person a no-show, or excuse them.
-- Late arrivals already come from clock-ins. A marked shift is left out of pay (nobody worked it).
ALTER TABLE "shifts" ADD COLUMN "attendance" text;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "attendance_note" text;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "attendance_at" timestamp;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "attendance_by_id" integer;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_attendance_by_id_people_id_fk" FOREIGN KEY ("attendance_by_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_attendance_kind" CHECK ("attendance" IS NULL OR "attendance" IN ('no_show', 'excused'));--> statement-breakpoint
-- A mark belongs to the person it was made for: giving the shift to someone else clears it.
CREATE OR REPLACE FUNCTION "shifts_clear_attendance"() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW."person_id" IS DISTINCT FROM OLD."person_id" THEN
    NEW."attendance" := NULL; NEW."attendance_note" := NULL; NEW."attendance_at" := NULL; NEW."attendance_by_id" := NULL;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "shifts_clear_attendance" BEFORE UPDATE OF "person_id" ON "shifts"
FOR EACH ROW EXECUTE FUNCTION "shifts_clear_attendance"();
