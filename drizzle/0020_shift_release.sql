ALTER TABLE "shifts" ADD COLUMN "released_by_id" integer;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "released_at" timestamp;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "release_note" text;--> statement-breakpoint
ALTER TABLE "shifts" ADD CONSTRAINT "shifts_released_by_id_people_id_fk" FOREIGN KEY ("released_by_id") REFERENCES "public"."people"("id") ON DELETE set null ON UPDATE no action;