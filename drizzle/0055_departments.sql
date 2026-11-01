-- Departments, phase 1 (2026-11-01): the tables and columns only. Every row is department 1 and nothing reads them yet.
CREATE TABLE "departments" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "departments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO "departments" ("id", "name") VALUES (1, coalesce((SELECT nullif(trim("value"), '') FROM "app_settings" WHERE "key" = 'departmentName'), 'Main department'));
--> statement-breakpoint
SELECT setval(pg_get_serial_sequence('"departments"', 'id'), 1);
--> statement-breakpoint
CREATE TABLE "department_members" (
	"department_id" integer NOT NULL REFERENCES "departments"("id") ON DELETE cascade,
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE cascade,
	"role" "person_role" DEFAULT 'employee' NOT NULL,
	"custom_role_id" integer REFERENCES "custom_roles"("id") ON DELETE set null,
	CONSTRAINT "department_members_department_id_person_id_pk" PRIMARY KEY("department_id","person_id")
);
--> statement-breakpoint
ALTER TABLE "department_members" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
INSERT INTO "department_members" ("department_id", "person_id", "role", "custom_role_id") SELECT 1, "id", "role", "custom_role_id" FROM "people";
--> statement-breakpoint
ALTER TABLE "show_types" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "time_punches" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "polls" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "audit_log" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "certifications" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "achievements" ADD COLUMN "department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id");
--> statement-breakpoint
ALTER TABLE "show_types" DROP CONSTRAINT IF EXISTS "show_types_name_unique";
--> statement-breakpoint
ALTER TABLE "show_types" ADD CONSTRAINT "show_types_department_name_unique" UNIQUE("department_id","name");
--> statement-breakpoint
ALTER TABLE "positions" DROP CONSTRAINT IF EXISTS "positions_name_unique";
--> statement-breakpoint
ALTER TABLE "positions" ADD CONSTRAINT "positions_department_name_unique" UNIQUE("department_id","name");
--> statement-breakpoint
CREATE INDEX "events_department_id_idx" ON "events" ("department_id");
