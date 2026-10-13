CREATE TYPE "public"."person_type" AS ENUM('full_time', 'tes', 'student');--> statement-breakpoint
CREATE TYPE "public"."shift_status" AS ENUM('open', 'offered', 'confirmed', 'declined');--> statement-breakpoint
CREATE TABLE "documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"uploaded_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"show_type_id" integer,
	"sport" text,
	"venue" text,
	"outlet" text,
	"call_time" timestamp NOT NULL,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "people" (
	"id" serial PRIMARY KEY NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"name" text GENERATED ALWAYS AS (first_name || ' ' || last_name) STORED NOT NULL,
	"email" text,
	"phone" text,
	"banner_id" text,
	"employee_id" text,
	"birthday" date,
	"joined_on" date DEFAULT now() NOT NULL,
	"type" "person_type" DEFAULT 'full_time' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"approved" boolean DEFAULT true NOT NULL,
	"notes" text
);
--> statement-breakpoint
CREATE TABLE "person_photos" (
	"person_id" integer PRIMARY KEY NOT NULL,
	"content_type" text NOT NULL,
	"data" "bytea" NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "person_positions" (
	"person_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	CONSTRAINT "person_positions_person_id_position_id_pk" PRIMARY KEY("person_id","position_id")
);
--> statement-breakpoint
CREATE TABLE "person_show_types" (
	"person_id" integer NOT NULL,
	"show_type_id" integer NOT NULL,
	CONSTRAINT "person_show_types_person_id_show_type_id_pk" PRIMARY KEY("person_id","show_type_id")
);
--> statement-breakpoint
CREATE TABLE "positions" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "positions_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "shifts" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	"person_id" integer,
	"status" "shift_status" DEFAULT 'open' NOT NULL,
	"starts_at" timestamp NOT NULL,
	"ends_at" timestamp NOT NULL
);
--> statement-breakpoint
CREATE TABLE "show_type_positions" (
	"show_type_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "show_type_positions_show_type_id_position_id_pk" PRIMARY KEY("show_type_id","position_id")
);
--> statement-breakpoint
CREATE TABLE "show_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT 'slate' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "show_types_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "unavailability" (
	"id" serial PRIMARY KEY NOT NULL,
	"person_id" integer NOT NULL,
	"day" date NOT NULL,
	"reason" text
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_show_type_id_show_types_id_fk" FOREIGN KEY ("show_type_id") REFERENCES "public"."show_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_photos" ADD CONSTRAINT "person_photos_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_positions" ADD CONSTRAINT "person_positions_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_positions" ADD CONSTRAINT "person_positions_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_show_types" ADD CONSTRAINT "person_show_types_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_show_types" ADD CONSTRAINT "person_show_types_show_type_id_show_types_id_fk" FOREIGN KEY ("show_type_id") REFERENCES "public"."show_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "show_type_positions" ADD CONSTRAINT "show_type_positions_show_type_id_show_types_id_fk" FOREIGN KEY ("show_type_id") REFERENCES "public"."show_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "show_type_positions" ADD CONSTRAINT "show_type_positions_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unavailability" ADD CONSTRAINT "unavailability_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "unavailability_person_day" ON "unavailability" USING btree ("person_id","day");