/**
 * Whether this is the demo site for prospective customers (DEMO_MODE=1 on its
 * own Vercel project and database; never on Auburn's). See src/lib/demo.ts.
 */
export const isDemo = () => ["1", "true", "yes", "on"].includes((process.env.DEMO_MODE ?? "").trim().toLowerCase());
