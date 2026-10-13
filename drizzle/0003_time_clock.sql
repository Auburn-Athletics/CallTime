CREATE TABLE "time_punches" (
	"id" serial PRIMARY KEY NOT NULL,
	"person_id" integer NOT NULL,
	"shift_id" integer,
	"clock_in" timestamp NOT NULL,
	"clock_out" timestamp,
	"source" text DEFAULT 'self' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "time_punches" ADD CONSTRAINT "time_punches_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_punches" ADD CONSTRAINT "time_punches_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE set null ON UPDATE no action;