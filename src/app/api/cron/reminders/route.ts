import { sendShiftReminders } from "@/lib/reminders";

/** For a scheduler such as Vercel Cron: GET with "Authorization: Bearer <CRON_SECRET>". */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("Not allowed", { status: 401 });
  return Response.json({ sent: await sendShiftReminders() });
}
