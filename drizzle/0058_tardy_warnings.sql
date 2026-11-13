-- Tardy warnings (Jake, 2026-11-13): at 3 clock-ins 2 to 10 minutes late in a semester,
-- the employee and every administrator get a warning.
ALTER TYPE "public"."notify_event" ADD VALUE IF NOT EXISTS 'tardy';--> statement-breakpoint
ALTER TYPE "public"."notify_event" ADD VALUE IF NOT EXISTS 'tardy_admin';
