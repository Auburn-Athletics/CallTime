CREATE TABLE "person_position_show_types" (
	"person_id" integer NOT NULL,
	"position_id" integer NOT NULL,
	"show_type_id" integer NOT NULL,
	CONSTRAINT "person_position_show_types_person_id_position_id_show_type_id_pk" PRIMARY KEY("person_id","position_id","show_type_id")
);
--> statement-breakpoint
ALTER TABLE "person_position_show_types" ADD CONSTRAINT "person_position_show_types_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_position_show_types" ADD CONSTRAINT "person_position_show_types_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_position_show_types" ADD CONSTRAINT "person_position_show_types_show_type_id_show_types_id_fk" FOREIGN KEY ("show_type_id") REFERENCES "public"."show_types"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Everyone keeps what they could work before: each of their positions on each show type they were approved for.
INSERT INTO "person_position_show_types" ("person_id", "position_id", "show_type_id")
SELECT pp."person_id", pp."position_id", pst."show_type_id"
FROM "person_positions" pp
JOIN "person_show_types" pst ON pst."person_id" = pp."person_id"
ON CONFLICT DO NOTHING;
