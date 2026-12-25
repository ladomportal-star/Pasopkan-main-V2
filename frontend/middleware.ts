/**
 * Vercel Routing Middleware: server-rendered tags for shared event links.
 *
 * The app renders in the browser, so link previews (Facebook, LINE, WhatsApp,
 * X) and the first crawl only see index.html. For /event/:id this fetches the
 * public event and writes its title, description, image and canonical URL into
 * index.html. The React app then loads and behaves exactly as before.
 *
 * Any failure (API slow or down) falls through to the normal page. A confirmed
 * missing event gets a real 404 status so it is not indexed.
 *
 * Keep this file free of imports: Vercel runs it on its own, and an import from src/ makes every
 * event page answer 500 there, although it builds and works locally.
 */
export const config = { matcher: '/event/:path*' };

/** The address the site answers on; the same as in src/components/SEO.tsx. */
const SITE_ORIGIN = 'https://www.pasopkan.la';
const API_ORIGIN = 'https://api.pasopkan.la';

/** Province names by code, as in src/lib/laosLocations.ts. */
const PROVINCES: Record<string, string> = {
  vt: 'Vientiane Prefecture', ps: 'Phongsaly', ln: 'Luang Namtha',
  od: 'Oudomxay', bk: 'Bokeo', lp: 'Luang Prabang',
  hp: 'Houaphanh', xb: 'Xayaboury', xk: 'Xieng Khouang',
  vp: 'Vientiane Province', bx: 'Borikhamxay', km: 'Khammouane',
  sk: 'Savannakhet', sl: 'Salavan', sg: 'Sekong',
  cp: 'Champasak', at: 'Attapeu', xs: 'Xaysomboun',
};

type PublicEvent = {
  id: string;
  slug?: string | null;
  title?: string;
  description?: string | null;
  venueName?: string | null;
  province?: string | null;
  startDate?: string | null;
  coverImageUrl?: string | null;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (ch) =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;',
  );

const plainText = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

function describe(event: PublicEvent) {
  const text = plainText(event.description ?? '');
  if (text) return text.length > 158 ? `${text.slice(0, 155).trimEnd()}...` : text;
  // The API gives the province as a code ("lp"); people search for its name.
  const province = PROVINCES[event.province ?? ''] ?? event.province;
  const where = [event.venueName, province].filter(Boolean).join(', ');
  return `Get tickets for ${event.title}${where ? ` at ${where}` : ''} on Pasopkan, Laos.`;
}

/** Public https URL for a cover image: stored `storage://listing-media/...`
 *  references are resolved by the API; plain https URLs are used as they are. */
async function publicImageUrl(ref?: string | null): Promise<string | null> {
  if (!ref) return null;
  if (/^https:\/\//.test(ref)) return ref;
  if (!ref.startsWith('storage://listing-media/')) return null;
  try {
    const res = await fetch(`${API_ORIGIN}/api/media/url?reference=${encodeURIComponent(ref)}`, {
      signal: AbortSignal.timeout(1500),
    });
    const body = res.ok ? ((await res.json()) as { url?: string }) : null;
    return body?.url && /^https:\/\//.test(body.url) ? body.url : null;
  } catch {
    return null;
  }
}

/** Replace one tag (matched by its identifying attribute) or add it to <head>. */
function setTag(html: string, pattern: RegExp, tag: string) {
  return pattern.test(html) ? html.replace(pattern, tag) : html.replace('</head>', `    ${tag}\n  </head>`);
}

export default async function middleware(request: Request): Promise<Response | undefined> {
  const url = new URL(request.url);
  const ref = decodeURIComponent(url.pathname.split('/')[2] ?? '');
  if (!ref) return undefined;

  try {
    const [eventRes, shellRes] = await Promise.all([
      fetch(`${API_ORIGIN}/api/events/${encodeURIComponent(ref)}`, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(2500),
      }),
      fetch(new URL('/index.html', url), { signal: AbortSignal.timeout(2500) }),
    ]);
    if (!shellRes.ok) return undefined;
    let html = await shellRes.text();

    if (eventRes.status === 404) {
      html = setTag(html, /<meta name="robots"[^>]*>/, '<meta name="robots" content="noindex" />');
      html = html.replace(/\s*<link rel="canonical"[^>]*>/, '');
      return new Response(html, {
        status: 404,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=0, s-maxage=60' },
      });
    }
    if (!eventRes.ok) return undefined;
    const { event } = (await eventRes.json()) as { event?: PublicEvent };
    if (!event?.title) return undefined;

    const pageUrl = `${SITE_ORIGIN}/event/${encodeURIComponent(event.slug || event.id)}`;
    const title = escapeHtml(`${event.title} | Pasopkan`);
    const description = escapeHtml(describe(event));
    const image = escapeHtml((await publicImageUrl(event.coverImageUrl)) ?? `${SITE_ORIGIN}/og-image.png`);

    html = setTag(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`);
    html = setTag(html, /<meta name="description"[^>]*>/, `<meta name="description" content="${description}" />`);
    html = setTag(html, /<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${pageUrl}" />`);
    html = setTag(html, /<meta property="og:type"[^>]*>/, '<meta property="og:type" content="website" />');
    html = setTag(html, /<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${title}" />`);
    html = setTag(html, /<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${description}" />`);
    html = setTag(html, /<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${pageUrl}" />`);
    html = setTag(html, /<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${image}" />`);
    // The default image's size no longer applies to an event cover.
    html = html.replace(/\s*<meta property="og:image:(width|height)"[^>]*>/g, '');
    html = setTag(html, /<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${title}" />`);
    html = setTag(html, /<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${description}" />`);
    html = setTag(html, /<meta name="twitter:image"[^>]*>/, `<meta name="twitter:image" content="${image}" />`);

    return new Response(html, {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        // Short edge cache: edits to an event show up in previews within minutes.
        'cache-control': 'public, max-age=0, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch {
    return undefined;
  }
}
