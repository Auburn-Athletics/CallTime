-- 2026-27 rate card (Jake, 2026-10-13). Columns: Linear per game, Digital per
-- hour, Football VB per game, Olympic VB per hour (our "VB per hour"). Matches
-- existing positions by name ignoring case, spaces and punctuation; adds any
-- position not there yet (only in a database already in use, so a brand new
-- one starts empty); and gives the new rates to everyone already approved.
-- A dash on the card is no rate. Equipment Setup's football rate is the
-- employee's own hourly rate on the card, so it is left blank here.
CREATE TEMP TABLE "rate_card" ("ord" integer, "name" text, "linear" integer, "hourly" integer, "football" integer, "vb" integer);--> statement-breakpoint
INSERT INTO "rate_card" VALUES
  (0, 'Producer', NULL::integer, 2300, NULL::integer, 1600),
  (1, 'Director', NULL::integer, 2300, NULL::integer, 1600),
  (2, 'AD', 45000, 1800, NULL::integer, NULL::integer),
  (3, 'AP', 45000, 1800, NULL::integer, NULL::integer),
  (4, 'TD', 40000, 1800, 25000, 1200),
  (5, 'Xpression Op', 35000, 1200, 15000, 1050),
  (6, 'Bug', 22500, 1200, NULL::integer, NULL::integer),
  (7, 'Lead Replay', 30000, 1600, 15000, 1200),
  (8, 'Replay Asst.', 25000, 1200, 12500, 1050),
  (9, 'Replay Beginner', 20000, 1050, 10000, 1050),
  (10, 'A1', 35000, 1800, 15000, 1050),
  (11, 'A2', 22500, 1200, 12500, NULL::integer),
  (12, 'V1/Shading', 25000, 1200, 20000, 1050),
  (13, 'Engineer 1', 30000, 1600, 22500, 1200),
  (14, 'Engineer 2', 22500, 1200, 17500, 1050),
  (15, 'Camera', 32500, 1600, 25000, 1200),
  (16, 'Stage Manager', 15000, 1050, NULL::integer, NULL::integer),
  (17, 'TOC', 15000, 1050, NULL::integer, NULL::integer),
  (18, 'Stats', 12500, 1050, NULL::integer, NULL::integer),
  (19, 'Utility', 12500, 1050, 12500, 1050),
  (20, 'Observe', 10000, 1050, 7500, 1050),
  (21, 'Show Control 1', NULL::integer, NULL::integer, 15000, 1200),
  (22, 'Show Control 2', NULL::integer, NULL::integer, 15000, 1050),
  (23, 'Piero', NULL::integer, NULL::integer, 15000, 1050),
  (24, 'DAK Stats', NULL::integer, NULL::integer, NULL::integer, 1050),
  (25, 'Live Editor', NULL::integer, NULL::integer, 12500, NULL::integer),
  (26, 'Logger', 7500, 1050, 7500, 1050),
  (27, 'VMix Replay', NULL::integer, NULL::integer, NULL::integer, 1200),
  (28, 'Equipment Setup', NULL::integer, 1600, NULL::integer, NULL::integer),
  (29, 'Runner', 12500, 1050, NULL::integer, NULL::integer);--> statement-breakpoint
UPDATE "positions" p SET "linear_rate_cents" = r."linear", "hourly_rate_cents" = r."hourly", "football_rate_cents" = r."football", "vb_rate_cents" = r."vb"
  FROM "rate_card" r WHERE lower(regexp_replace(p."name", '[^a-zA-Z0-9]', '', 'g')) = lower(regexp_replace(r."name", '[^a-zA-Z0-9]', '', 'g'));--> statement-breakpoint
INSERT INTO "positions" ("name", "sort_order", "linear_rate_cents", "hourly_rate_cents", "football_rate_cents", "vb_rate_cents")
  SELECT r."name", COALESCE((SELECT max("sort_order") FROM "positions"), 0) + 1 + r."ord", r."linear", r."hourly", r."football", r."vb"
  FROM "rate_card" r WHERE EXISTS (SELECT 1 FROM "people") AND NOT EXISTS (SELECT 1 FROM "positions" p WHERE lower(regexp_replace(p."name", '[^a-zA-Z0-9]', '', 'g')) = lower(regexp_replace(r."name", '[^a-zA-Z0-9]', '', 'g')));--> statement-breakpoint
UPDATE "person_positions" pp SET "linear_rate_cents" = p."linear_rate_cents", "hourly_rate_cents" = p."hourly_rate_cents", "football_rate_cents" = p."football_rate_cents", "vb_rate_cents" = p."vb_rate_cents"
  FROM "positions" p, "rate_card" r WHERE pp."position_id" = p."id" AND lower(regexp_replace(p."name", '[^a-zA-Z0-9]', '', 'g')) = lower(regexp_replace(r."name", '[^a-zA-Z0-9]', '', 'g'));--> statement-breakpoint
DROP TABLE "rate_card";
