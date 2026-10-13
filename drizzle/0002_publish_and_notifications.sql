CREATE TABLE "notifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"person_id" integer NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp NOT NULL,
	"emailed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "published_at" timestamp;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;