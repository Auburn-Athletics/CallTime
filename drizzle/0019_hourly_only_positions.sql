ALTER TABLE "positions" ADD COLUMN "hourly_only" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "positions" ADD COLUMN "tes_rate_cents" integer;--> statement-breakpoint
-- Jake, 2026-10-13: Office Hours and Training positions pay one hourly rate,
-- $9 for students and $11 for TES, whatever the show type.
UPDATE "positions" SET "hourly_only" = true, "hourly_rate_cents" = 900, "tes_rate_cents" = 1100, "vb_rate_cents" = NULL, "linear_rate_cents" = NULL, "football_rate_cents" = NULL
  WHERE lower(regexp_replace("name", '[^a-zA-Z0-9]', '', 'g')) = 'officehours' OR lower("name") LIKE 'training%';--> statement-breakpoint
UPDATE "person_positions" pp SET "hourly_rate_cents" = CASE WHEN pe."type" = 'tes' THEN p."tes_rate_cents" ELSE p."hourly_rate_cents" END,
  "vb_rate_cents" = NULL, "linear_rate_cents" = NULL, "football_rate_cents" = NULL
  FROM "positions" p, "people" pe WHERE pp."position_id" = p."id" AND pp."person_id" = pe."id" AND p."hourly_only";
