ALTER TYPE "public"."person_type" ADD VALUE 'psc';--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "psc_rate_cents" integer;