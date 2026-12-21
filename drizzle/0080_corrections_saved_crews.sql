-- Dec 21 2026 walkthrough build: Forgot to Clock Out requests (an employee asks for the clock-out time they forgot; an
-- administrator approves or declines) and Saved Crews (a crew kept per sport, to put on any later game).
CREATE TABLE IF NOT EXISTS "time_corrections" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id"),
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE cascade,
	"punch_id" integer REFERENCES "time_punches"("id") ON DELETE cascade,
	"clock_out_at" timestamp NOT NULL,
	"note" text,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"decided_by_id" integer REFERENCES "people"("id") ON DELETE set null,
	"decided_at" timestamp
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "time_corrections_status" ON "time_corrections" ("status", "created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "time_corrections_one_open" ON "time_corrections" ("punch_id") WHERE "status" = 'open';--> statement-breakpoint
ALTER TABLE "time_corrections" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "saved_crews" (
	"id" serial PRIMARY KEY NOT NULL,
	"department_id" integer DEFAULT 1 NOT NULL REFERENCES "departments"("id"),
	"name" text NOT NULL,
	"sport" text DEFAULT '' NOT NULL,
	"show_type_id" integer REFERENCES "show_types"("id") ON DELETE set null,
	"created_by_id" integer REFERENCES "people"("id") ON DELETE set null,
	"created_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "saved_crews" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "saved_crew_slots" (
	"id" serial PRIMARY KEY NOT NULL,
	"crew_id" integer NOT NULL REFERENCES "saved_crews"("id") ON DELETE cascade,
	"position_id" integer NOT NULL REFERENCES "positions"("id") ON DELETE cascade,
	"person_id" integer NOT NULL REFERENCES "people"("id") ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "saved_crew_slots_unique" ON "saved_crew_slots" ("crew_id", "position_id", "person_id");--> statement-breakpoint
ALTER TABLE "saved_crew_slots" ENABLE ROW LEVEL SECURITY;
