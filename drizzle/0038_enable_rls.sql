-- Supabase exposes the public schema through its web API (PostgREST) to anyone with the project URL.
-- CallTime never uses that API: the app connects as the tables' owner, which Row-Level Security
-- doesn't apply to. Turning RLS on with no policies shuts the API out of every table (Jake, 2026-10-20).
-- New tables need the same line in their migration; test/rls.test.ts checks.
ALTER TABLE "app_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "availability_slots" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "documents" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "leave_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "login_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notification_opt_outs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "people" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "person_photos" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "person_position_show_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "person_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "person_show_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "pickup_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scheduler_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "scheduler_show_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shift_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shift_releases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shift_reminders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shift_swaps" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shifts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "show_type_positions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "show_types" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "time_punches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "unavailability" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER FUNCTION "shift_history_log"() SET search_path = public, pg_temp;
