ALTER TABLE "time_punches" ADD COLUMN "show_type_id" integer;--> statement-breakpoint
ALTER TABLE "time_punches" ADD COLUMN "position_id" integer;--> statement-breakpoint
ALTER TABLE "time_punches" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "time_punches" ADD CONSTRAINT "time_punches_show_type_id_show_types_id_fk" FOREIGN KEY ("show_type_id") REFERENCES "public"."show_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "time_punches" ADD CONSTRAINT "time_punches_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE set null ON UPDATE no action;