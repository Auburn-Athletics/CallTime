-- Security review (2026-11-18): data protection and privacy.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
-- Birthdays are month and day only: the year is dropped and every birthday is kept in the year 2000
-- (a leap year, so Feb 29 fits). Coworkers see one only when its owner turns show_birthday on.
UPDATE "people" SET "birthday" = make_date(2000, extract(month FROM "birthday")::int, extract(day FROM "birthday")::int) WHERE "birthday" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "show_birthday" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Location checks for automatic clock-out start only after the person agrees (Profile, once).
ALTER TABLE "people" ADD COLUMN "location_consent_at" timestamp;--> statement-breakpoint
-- Class import used to keep course titles in availability notes; they're now just "Class".
UPDATE "availability_slots" SET "notes" = 'Class' WHERE "notes" LIKE 'Class: %';
