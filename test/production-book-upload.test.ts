import { eq } from "drizzle-orm";
import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { form, redirectOf, seedDepartment, signInAs } from "./harness";

// Uploading a production book (Jake, 2026-12-09): who may, the opponent check, and one book per game.

async function book(away: string) {
  const wb = new ExcelJS.Workbook();
  const safety = wb.addWorksheet("Safety, Parking, & Crew");
  safety.getCell("B45").value = "Away Team:";
  safety.getCell("C45").value = away;
  const cam = wb.addWorksheet("Camera");
  ["PCRA Show Name", "Unique ID", "CCU/Source", "Location"].forEach((h, i) => (cam.getCell(5, 4 + i).value = h));
  ["Camera 1", "Location 1", "CCU 5", "Game"].forEach((v, i) => (cam.getCell(6, 4 + i).value = v));
  return new File([Buffer.from(await wb.xlsx.writeBuffer())], "book.xlsx");
}
const upload = (eventId: number, file: File, extra: Record<string, string> = {}) => {
  const f = form({ eventId, ...extra });
  f.set("file", file);
  return f;
};

describe("uploading a production book", () => {
  let d: Awaited<ReturnType<typeof seedDepartment>>;
  let actions: typeof import("@/app/actions");
  let books: typeof import("@/app/admin/production-book-actions");
  let lib: typeof import("@/lib/production-books");
  let time: typeof import("@/lib/time");
  let features: typeof import("@/lib/features");
  let eventId = 0;

  beforeAll(async () => {
    d = await seedDepartment();
    actions = await import("@/app/actions");
    books = await import("@/app/admin/production-book-actions");
    lib = await import("@/lib/production-books");
    time = await import("@/lib/time");
    features = await import("@/lib/features");
    await signInAs(d.admin.id);
    const to = await redirectOf(
      actions.createEvent(
        form({
          title: "EKU",
          showTypeId: d.show.id,
          day: time.addDays(time.today(), 5),
          start: "17:00",
          end: "20:00",
          [`pos-${d.camera.id}`]: "on",
          [`count-${d.camera.id}`]: 1,
        }),
      ),
    );
    eventId = Number(to.split("/").pop()!.split("?")[0]);
    await d.db.update(d.s.events).set({ opponent: "Eastern Kentucky", homeAway: "home" }).where(eq(d.s.events.id, eventId));
  });

  it("is off until an administrator turns it on", async () => {
    expect(await books.uploadProductionBook(null, upload(eventId, await book("Eastern Kentucky")))).toMatchObject({
      error: expect.stringMatching(/turned off/),
    });
  });

  it("asks before attaching a book for another opponent, and keeps one book per game", async () => {
    features.setFeatures({ ...features.features(), productionBooks: true });
    await signInAs(d.admin.id);
    const wrong = await books.uploadProductionBook(null, upload(eventId, await book("Florida")));
    expect(wrong).toMatchObject({ warn: expect.stringContaining("Florida") });
    expect((await lib.booksForGames([eventId])).size).toBe(0);
    expect(await books.uploadProductionBook(null, upload(eventId, await book("Florida"), { force: "1" }))).toMatchObject({ ok: expect.any(String) });
    expect(await books.uploadProductionBook(null, upload(eventId, await book("Eastern Kentucky")))).toMatchObject({ ok: expect.any(String) });
    const got = await lib.booksForGames([eventId]);
    expect(got.size).toBe(1);
    expect(got.get(eventId)?.awayTeam).toBe("Eastern Kentucky");
  });

  it("lets Full-Time Staff upload only for the shows they schedule", async () => {
    await signInAs(d.sched.id);
    expect(await books.uploadProductionBook(null, upload(eventId, await book("Eastern Kentucky")))).toMatchObject({
      error: expect.stringMatching(/games you schedule/),
    });
    await d.db.insert(d.s.schedulerShowTypes).values({ personId: d.sched.id, showTypeId: d.show.id });
    expect(await books.uploadProductionBook(null, upload(eventId, await book("Eastern Kentucky")))).toMatchObject({ ok: expect.any(String) });
    await signInAs(d.ann.id);
    expect(await books.uploadProductionBook(null, upload(eventId, await book("Eastern Kentucky")))).toMatchObject({
      error: expect.stringMatching(/games you schedule/),
    });
  });
});
