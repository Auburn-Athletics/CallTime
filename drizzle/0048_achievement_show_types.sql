-- Achievements can count several show types (Jake, 2026-10-26), e.g. every show type but trainings and Office Hours.
ALTER TABLE "achievements" ADD COLUMN IF NOT EXISTS "show_type_ids" integer[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
	IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'achievements' AND column_name = 'show_type_id') THEN
		UPDATE "achievements" SET "show_type_ids" = ARRAY["show_type_id"] WHERE "show_type_id" IS NOT NULL;
		ALTER TABLE "achievements" DROP COLUMN "show_type_id";
	END IF;
END $$;
