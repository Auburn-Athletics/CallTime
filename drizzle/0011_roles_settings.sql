CREATE TYPE "public"."person_role" AS ENUM('employee', 'scheduler', 'admin');--> statement-breakpoint
CREATE TABLE "app_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scheduler_positions" (
	"person_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	CONSTRAINT "scheduler_positions_person_id_position_id_pk" PRIMARY KEY("person_id","position_id")
);
--> statement-breakpoint
CREATE TABLE "scheduler_show_types" (
	"person_id" integer NOT NULL,
	"show_type_id" integer NOT NULL,
	CONSTRAINT "scheduler_show_types_person_id_show_type_id_pk" PRIMARY KEY("person_id","show_type_id")
);
--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "role" "person_role" DEFAULT 'employee' NOT NULL;--> statement-breakpoint
ALTER TABLE "scheduler_positions" ADD CONSTRAINT "scheduler_positions_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduler_positions" ADD CONSTRAINT "scheduler_positions_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduler_show_types" ADD CONSTRAINT "scheduler_show_types_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduler_show_types" ADD CONSTRAINT "scheduler_show_types_show_type_id_show_types_id_fk" FOREIGN KEY ("show_type_id") REFERENCES "public"."show_types"("id") ON DELETE cascade ON UPDATE no action;