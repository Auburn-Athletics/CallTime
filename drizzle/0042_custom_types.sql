CREATE TABLE "custom_roles" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"base" "person_role" NOT NULL,
	"powers" text[] DEFAULT '{}'::text[] NOT NULL,
	CONSTRAINT "custom_roles_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "employee_types" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"works_like" "person_type" NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "employee_types_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "rate_types" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text,
	"per_hour" boolean NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "employee_type_id" integer;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "custom_role_id" integer;--> statement-breakpoint
ALTER TABLE "person_positions" ADD COLUMN "extra_rates" jsonb;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "extra_rates" jsonb;--> statement-breakpoint
ALTER TABLE "show_types" ADD COLUMN "rate_key" text;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_employee_type_id_employee_types_id_fk" FOREIGN KEY ("employee_type_id") REFERENCES "public"."employee_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "people" ADD CONSTRAINT "people_custom_role_id_custom_roles_id_fk" FOREIGN KEY ("custom_role_id") REFERENCES "public"."custom_roles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "custom_roles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "employee_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "rate_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
INSERT INTO "employee_types" ("name", "works_like", "sort_order") VALUES ('Student', 'student', 0), ('TES', 'tes', 1), ('PSC', 'psc', 2), ('Full-time', 'full_time', 3);--> statement-breakpoint
UPDATE "people" SET "employee_type_id" = et."id" FROM "employee_types" et WHERE et."works_like" = "people"."type";--> statement-breakpoint
INSERT INTO "rate_types" ("key", "per_hour", "sort_order") VALUES ('hourly', true, 0), ('vb', true, 1), ('linear', false, 2), ('football', false, 3), ('wepav', true, 4);
