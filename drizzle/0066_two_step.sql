-- 2-Step Sign-In with an authenticator app (Jake, 2026-11-20; src/lib/two-step.ts).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
CREATE TABLE "two_step" (
  "person_id" integer PRIMARY KEY NOT NULL REFERENCES "public"."people"("id") ON DELETE cascade,
  "secret" text NOT NULL,
  "confirmed_at" timestamp,
  "last_step" integer DEFAULT 0 NOT NULL,
  "backup_codes" text[] DEFAULT '{}'::text[] NOT NULL,
  "created_at" timestamp NOT NULL
);--> statement-breakpoint
ALTER TABLE "two_step" ENABLE ROW LEVEL SECURITY;
