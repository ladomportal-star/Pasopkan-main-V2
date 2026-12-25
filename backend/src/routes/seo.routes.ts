import { Router } from "express";
import { db } from "../config/database.ts";
import { env } from "../config/env.ts";

const router = Router();

/** Public site origin used in sitemap URLs: the address that answers itself (pasopkan.la forwards). */
const SITE_ORIGIN = (process.env.PUBLIC_SITE_URL || "https://www.pasopkan.la").replace(/\/+$/, "");

const STATIC_PATHS = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/category/festival", changefreq: "daily", priority: "0.8" },
  { path: "/category/sports", changefreq: "daily", priority: "0.8" },
  { path: "/category/workshop", changefreq: "daily", priority: "0.8" },
  { path: "/category/voucher", changefreq: "daily", priority: "0.8" },
  { path: "/about", changefreq: "monthly", priority: "0.4" },
  { path: "/contact", changefreq: "monthly", priority: "0.4" },
  { path: "/help", changefreq: "monthly", priority: "0.4" },
  { path: "/terms", changefreq: "yearly", priority: "0.2" },
  { path: "/privacy", changefreq: "yearly", priority: "0.2" },
] as const;

const escapeXml = (value: string) =>
  value.replace(/[<>&'"]/g, (ch) =>
    ch === "<"
      ? "&lt;"
      : ch === ">"
        ? "&gt;"
        : ch === "&"
          ? "&amp;"
          : ch === "'"
            ? "&apos;"
            : "&quot;",
  );

/** Every public, indexable URL: fixed pages plus each public event. */
router.get("/seo/sitemap.xml", async (_req, res) => {
  const events = await db.event.findMany({
    where: {
      status: { in: ["published", "sold_out", "completed"] },
      eventPrivacy: "public",
      organizer: { user: { isSuspended: false, deletedAt: null } },
    },
    select: { id: true, slug: true, status: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: 45000, // sitemap protocol limit is 50,000 URLs per file
  });
  const urls = [
    ...STATIC_PATHS.map(
      (page) =>
        `<url><loc>${SITE_ORIGIN}${page.path}</loc><changefreq>${page.changefreq}</changefreq><priority>${page.priority}</priority></url>`,
    ),
    ...events.map(
      (event) =>
        `<url><loc>${SITE_ORIGIN}/event/${escapeXml(encodeURIComponent(event.slug || event.id))}</loc>` +
        `<lastmod>${event.updatedAt.toISOString()}</lastmod>` +
        `<changefreq>${event.status === "completed" ? "monthly" : "daily"}</changefreq>` +
        `<priority>${event.status === "completed" ? "0.3" : "0.9"}</priority></url>`,
    ),
  ];
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  // Cacheable at the edge; overrides the API's default no-store.
  res.setHeader("Cache-Control", env.isProd ? "public, max-age=3600" : "no-store");
  res.send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`,
  );
});

export default router;
