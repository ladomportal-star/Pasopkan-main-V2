import { db } from "../config/database.ts";
import { logger } from "../utils/logger.ts";

type SlugClient = Pick<typeof db, "event">;

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * The readable part of an event's web address, built from its title.
 * Letters of any script are kept (Lao titles stay Lao); everything else becomes "-".
 */
export function slugify(title: string): string {
  const slug = title
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/, "");
  if (!slug) return "event";
  // Event addresses that look like a UUID are read as an id, never as a slug.
  return UUID.test(slug) ? `${slug}-event` : slug;
}

/** A slug for this title that no other event uses: "name", then "name-2", "name-3", … */
export async function uniqueEventSlug(
  client: SlugClient,
  title: string,
  exceptId?: string,
): Promise<string> {
  const base = slugify(title);
  const taken = await client.event.findMany({
    where: { slug: { startsWith: base }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { slug: true },
  });
  const used = new Set(taken.map((e) => e.slug));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Give every event without a slug one; published events first, so they get the plain name. */
export async function backfillEventSlugs(): Promise<number> {
  const events = await db.event.findMany({
    where: { slug: null },
    select: { id: true, title: true, status: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  const rank = (s: string) => (["published", "sold_out"].includes(s) ? 0 : 1);
  events.sort((a, b) => rank(a.status) - rank(b.status));
  let done = 0;
  for (const event of events) {
    try {
      const slug = await uniqueEventSlug(db, event.title, event.id);
      const res = await db.event.updateMany({
        where: { id: event.id, slug: null },
        data: { slug },
      });
      done += res.count;
    } catch (err) {
      logger.error(`[slug] could not set the slug of event ${event.id}:`, (err as Error).message);
    }
  }
  return done;
}
