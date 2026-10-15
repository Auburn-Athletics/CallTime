// Fills an empty database with the sample department (src/lib/sample-data.ts). Run with `npm run seed`.
import { getDb } from "../src/db";
import { positions } from "../src/db/schema";
import { seedSampleDepartment } from "../src/lib/sample-data";

async function main() {
  const db = await getDb();
  const existing = await db.select().from(positions).limit(1);
  if (existing.length) {
    console.log("Database already has data; skipping seed.");
    return;
  }
  const added = await seedSampleDepartment(db);
  console.log(`Seeded ${added.people} people and ${added.events} events.`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
