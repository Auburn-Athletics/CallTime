-- How an administrator or scheduler signs in (Jake, 2026-11-30): emailed code, authenticator app, or Face ID only.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "sign_in_method" text DEFAULT 'email' NOT NULL;
