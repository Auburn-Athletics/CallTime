-- Availability Reminders (Jake, 2026-11-18): 3 days and 1 day before a month's availability is due,
-- everyone who hasn't put it in yet is reminded. Its own alert, so each person can turn it off.
ALTER TYPE "public"."notify_event" ADD VALUE IF NOT EXISTS 'availability_due';
