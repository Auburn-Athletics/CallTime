CREATE TABLE "availability_slots" (
	"id" serial PRIMARY KEY NOT NULL,
	"person_id" integer NOT NULL,
	"start_day" date NOT NULL,
	"start_time" text,
	"end_time" text,
	"repeat_days" text DEFAULT '' NOT NULL,
	"until_day" date,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "availability_slots" ADD CONSTRAINT "availability_slots_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;