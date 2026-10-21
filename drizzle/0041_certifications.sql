ALTER TYPE "public"."notify_event" ADD VALUE 'cert_expiring';--> statement-breakpoint
ALTER TYPE "public"."notify_event" ADD VALUE 'cert_expiring_admin';--> statement-breakpoint
CREATE TABLE "certifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"valid_months" integer,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "certifications_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "person_certifications" (
	"id" serial PRIMARY KEY NOT NULL,
	"person_id" integer NOT NULL,
	"certification_id" integer NOT NULL,
	"earned_on" date,
	"expires_on" date,
	"note" text,
	"proof_name" text,
	"proof_type" text,
	"proof" "bytea",
	"updated_at" timestamp NOT NULL,
	"warned_at" timestamp,
	"expired_notice_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "position_certifications" (
	"position_id" integer NOT NULL,
	"certification_id" integer NOT NULL,
	CONSTRAINT "position_certifications_position_id_certification_id_pk" PRIMARY KEY("position_id","certification_id")
);
--> statement-breakpoint
ALTER TABLE "person_certifications" ADD CONSTRAINT "person_certifications_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_certifications" ADD CONSTRAINT "person_certifications_certification_id_certifications_id_fk" FOREIGN KEY ("certification_id") REFERENCES "public"."certifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "position_certifications" ADD CONSTRAINT "position_certifications_position_id_positions_id_fk" FOREIGN KEY ("position_id") REFERENCES "public"."positions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "position_certifications" ADD CONSTRAINT "position_certifications_certification_id_certifications_id_fk" FOREIGN KEY ("certification_id") REFERENCES "public"."certifications"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "person_certifications_person_cert" ON "person_certifications" USING btree ("person_id","certification_id");--> statement-breakpoint
ALTER TABLE "certifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "position_certifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "person_certifications" ENABLE ROW LEVEL SECURITY;
