ALTER TABLE "person_positions" ADD COLUMN "wep_av_rate_cents" integer;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "wep_av_rate_cents" integer;--> statement-breakpoint
-- WEP-AV shows paid the Digital rate until now, so each WEP-AV rate starts there (Jake changes them on Payroll > Time Card).
UPDATE "positions" SET "wep_av_rate_cents" = "hourly_rate_cents" WHERE NOT "hourly_only" AND "wep_av_rate_cents" IS NULL;--> statement-breakpoint
UPDATE "person_positions" pp SET "wep_av_rate_cents" = pp."hourly_rate_cents" FROM "positions" p WHERE p."id" = pp."position_id" AND NOT p."hourly_only" AND pp."wep_av_rate_cents" IS NULL;
