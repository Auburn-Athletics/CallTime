-- Jake, 2026-10-14: the "Office Hours CLOCK-IN" position pays one hourly rate, like
-- Office Hours ($9 students, $11 TES), instead of the four per show type rates.
-- 0019 only matched the exact name "Office Hours". Only positions not yet hourly-only change.
UPDATE "person_positions" pp SET "hourly_rate_cents" = CASE WHEN pe."type" = 'tes' THEN 1100 ELSE 900 END,
  "vb_rate_cents" = NULL, "linear_rate_cents" = NULL, "football_rate_cents" = NULL
  FROM "positions" p, "people" pe
  WHERE pp."position_id" = p."id" AND pp."person_id" = pe."id" AND NOT p."hourly_only"
    AND lower(regexp_replace(p."name", '[^a-zA-Z0-9]', '', 'g')) LIKE 'officehours%';--> statement-breakpoint
UPDATE "positions" SET "hourly_only" = true, "hourly_rate_cents" = 900, "tes_rate_cents" = 1100, "vb_rate_cents" = NULL, "linear_rate_cents" = NULL, "football_rate_cents" = NULL
  WHERE NOT "hourly_only" AND lower(regexp_replace("name", '[^a-zA-Z0-9]', '', 'g')) LIKE 'officehours%';
