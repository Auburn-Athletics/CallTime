// Runs the database updates (drizzle/) once, while a new version is built, before it goes live
// (2026-10-22). Running them when servers started let several copies race, which caused the
// Oct 13 outage. If an update fails, the build fails and the version already live stays up.
// Only production builds run them: a preview build of a branch must not change the live database.
import { migrateDatabase } from "../src/db";

async function main() {
  if (!process.env.DATABASE_URL) return console.log("No DATABASE_URL: skipping database updates.");
  if (process.env.VERCEL && process.env.VERCEL_ENV !== "production")
    return console.log(`Vercel ${process.env.VERCEL_ENV} build: skipping database updates.`);
  await migrateDatabase();
  console.log("Database is up to date.");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error("Database update failed:", err);
    process.exit(1);
  },
);
