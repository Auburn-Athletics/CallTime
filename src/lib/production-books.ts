import { and, desc, eq, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings, events, people, positions, productionBooks } from "@/db/schema";
import { inDepartment } from "@/lib/department";
import { features } from "@/lib/features";
import { formatShortDay } from "@/lib/time";
import { buildGlance, guessKind, parseBook, type BookData, type GlanceData, type PositionKind } from "@/lib/production-book";

// Production Books (Jake, 2026-12-09): the stored books, which kind of work each position is, and Show at a Glance for a
// person's shifts. Only their own shifts get one, and only when an administrator has turned Production Books on.

const KINDS_KEY = "productionBookKinds";
const KINDS: PositionKind[] = ["camera", "replay", "td", "engineer", "none"];

/** The game a book hangs off: its first crew. */
export const bookKeyOf = (event: { id: number; groupId: number | null }) => event.groupId ?? event.id;

/** What kind of work each position is, from Admin settings where set, else guessed from its name. */
export async function positionKinds(list?: { id: number; name: string }[]): Promise<Map<number, PositionKind>> {
  const db = await getDb();
  const all =
    list ??
    (await db
      .select({ id: positions.id, name: positions.name })
      .from(positions)
      .where(await inDepartment(positions.departmentId)));
  let saved: Record<string, string> = {};
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, KINDS_KEY));
  if (row) {
    try {
      const parsed = JSON.parse(row.value) as unknown;
      if (parsed && typeof parsed === "object") saved = parsed as Record<string, string>;
    } catch {
      saved = {};
    }
  }
  return new Map(all.map((p) => [p.id, (KINDS as string[]).includes(saved[p.id]) ? (saved[p.id] as PositionKind) : guessKind(p.name)]));
}

export const kindsSettingKey = KINDS_KEY;
export const isKind = (v: string): v is PositionKind => (KINDS as string[]).includes(v);

export type StoredBook = { id: number; eventId: number; awayTeam: string; sport: string; sourceName: string; uploadedAt: string; book: BookData };

export async function booksForGames(keys: number[]): Promise<Map<number, StoredBook>> {
  const out = new Map<number, StoredBook>();
  if (!keys.length) return out;
  const db = await getDb();
  const rows = await db
    .select()
    .from(productionBooks)
    .where(and(inArray(productionBooks.eventId, keys), await inDepartment(productionBooks.departmentId)));
  for (const r of rows) {
    const book = parseBook(r.data);
    if (book)
      out.set(r.eventId, {
        id: r.id,
        eventId: r.eventId,
        awayTeam: r.awayTeam,
        sport: r.sport,
        sourceName: r.sourceName,
        uploadedAt: r.uploadedAt,
        book,
      });
  }
  return out;
}

/** The book from the last home game of the same sport before this one (Jake, 2026-12-09), to show what changed. */
async function previousBook(thisBook: StoredBook, gameStartsAt: string): Promise<{ book: BookData; label: string } | null> {
  const db = await getDb();
  const sport = thisBook.sport.trim().toLowerCase();
  if (!sport) return null;
  const rows = await db
    .select({
      id: productionBooks.id,
      data: productionBooks.data,
      sport: productionBooks.sport,
      away: productionBooks.awayTeam,
      startsAt: events.startsAt,
    })
    .from(productionBooks)
    .innerJoin(events, eq(events.id, productionBooks.eventId))
    .where(
      and(
        await inDepartment(productionBooks.departmentId),
        ne(productionBooks.eventId, thisBook.eventId),
        lt(events.startsAt, gameStartsAt),
        or(isNull(events.homeAway), ne(events.homeAway, "away")),
      ),
    )
    .orderBy(desc(events.startsAt))
    .limit(40);
  const hit = rows.find((r) => r.sport.trim().toLowerCase() === sport);
  const book = hit && parseBook(hit.data);
  return hit && book ? { book, label: `the last home game, vs. ${hit.away} on ${formatShortDay(hit.startsAt)}` } : null;
}

type ShiftLike = { id: number; eventId: number; positionId: number; showTypeName?: string | null };

/** Show at a Glance for each of a person's shifts that has one (empty when Production Books is off). */
export async function glanceForShifts(shiftRows: ShiftLike[], personId: number): Promise<Map<number, GlanceData>> {
  const out = new Map<number, GlanceData>();
  if (!features().productionBooks || !shiftRows.length) return out;
  const db = await getDb();
  const eventRows = await db
    .select({ id: events.id, groupId: events.groupId, opponent: events.opponent, startsAt: events.startsAt })
    .from(events)
    .where(inArray(events.id, [...new Set(shiftRows.map((s) => s.eventId))]));
  const eventOf = new Map(eventRows.map((e) => [e.id, e]));
  const books = await booksForGames([...new Set(eventRows.map(bookKeyOf))]);
  if (!books.size) return out;
  const [me] = await db.select({ first: people.firstName, last: people.lastName }).from(people).where(eq(people.id, personId));
  if (!me) return out;
  const kinds = await positionKinds();
  const earlier = new Map<number, { book: BookData; label: string } | null>();
  for (const s of shiftRows) {
    const ev = eventOf.get(s.eventId);
    const stored = ev && books.get(bookKeyOf(ev));
    const kind = kinds.get(s.positionId) ?? "none";
    if (!ev || !stored || kind === "none") continue;
    let prev = null;
    if (kind === "td" || kind === "engineer") {
      if (!earlier.has(stored.id)) earlier.set(stored.id, await previousBook(stored, ev.startsAt));
      prev = earlier.get(stored.id) ?? null;
    }
    const glance = buildGlance({
      kind,
      book: stored.book,
      prev,
      videoboard: /video ?board/i.test(s.showTypeName ?? ""),
      personName: `${me.first} ${me.last}`,
      opponent: ev.opponent ?? stored.awayTeam,
    });
    if (glance) out.set(s.id, glance);
  }
  return out;
}
