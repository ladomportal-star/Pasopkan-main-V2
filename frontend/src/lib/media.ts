const imageFields = new Set(['avatarUrl', 'coverImageUrl', 'zoneImageUrl', 'logoUrl', 'eventOrganizerLogo']);
type Upload = (data: string, visibility: 'public' | 'private') => Promise<string>;
type Resolve = (reference: string) => Promise<string>;

/** Upload only known image fields. Descriptions and arbitrary strings are never uploads. */
export async function prepareMedia(
  value: unknown,
  upload: Upload,
  cache = new Map<string, Promise<string>>(),
): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map(v => prepareMedia(v, upload, cache)));
  if (!value || typeof value !== 'object') return value;
  const uploadOnce = (data: string, visibility: 'public' | 'private') => {
    const cacheKey = `${visibility}:${data}`;
    let pending = cache.get(cacheKey);
    if (!pending) {
      pending = upload(data, visibility);
      cache.set(cacheKey, pending);
    }
    return pending;
  };
  const out: Record<string, unknown> = { ...value };
  for (const [key, entry] of Object.entries(out)) {
    if (imageFields.has(key) && typeof entry === 'string' && entry.startsWith('data:')) {
      out[key] = await uploadOnce(entry, key === 'avatarUrl' ? 'private' : 'public');
    } else if (key === 'galleryUrls' && Array.isArray(entry)) {
      out[key] = await Promise.all(entry.map(v => typeof v === 'string' && v.startsWith('data:') ? uploadOnce(v, 'public') : v));
    } else if (entry && typeof entry === 'object') out[key] = await prepareMedia(entry, upload, cache);
  }
  return out;
}

const PUBLIC_REFERENCE = /^storage:\/\/listing-media\/[a-zA-Z0-9_-]+\/[a-f0-9-]+\.(?:png|jpeg|webp)$/;

/**
 * Public-bucket images have a fixed, permanent URL, so the browser can build it
 * instead of asking the API once per image. Returns null when it cannot (private
 * images, unknown formats, or no Supabase URL configured); the caller then asks the API.
 */
export function publicMediaUrl(reference: string, supabaseUrl: string | undefined): string | null {
  const base = String(supabaseUrl ?? '').trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base) || !PUBLIC_REFERENCE.test(reference)) return null;
  return `${base}/storage/v1/object/public/${reference.slice('storage://'.length)}`;
}

/** Canonical references remain unchanged; temporary display URLs are separate fields. */
export async function resolveMedia(
  value: unknown,
  resolve: Resolve,
  cache = new Map<string, Promise<string>>(),
): Promise<unknown> {
  if (Array.isArray(value)) return Promise.all(value.map(v => resolveMedia(v, resolve, cache)));
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = { ...value };
  const display = async (v: unknown) => {
    if (typeof v !== 'string' || !v.startsWith('storage://')) return v;
    let pending = cache.get(v);
    if (!pending) {
      pending = resolve(v).catch(() => '');
      cache.set(v, pending);
    }
    return pending;
  };
  for (const [key, entry] of Object.entries(out)) {
    if (imageFields.has(key)) out[key + 'Display'] = await display(entry);
    else if (key === 'galleryUrls' && Array.isArray(entry)) out.galleryUrlsDisplay = await Promise.all(entry.map(display));
    else if (entry && typeof entry === 'object') out[key] = await resolveMedia(entry, resolve, cache);
  }
  return out;
}

const SUPABASE_PUBLIC_IMAGE =
  /^(https:\/\/[a-z0-9-]+\.supabase\.co)\/storage\/v1\/object\/public\/(listing-media\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9-]+\.(?:png|jpe?g|webp))$/;

/**
 * A resized copy of a public Supabase image, served by Supabase's image renderer
 * (WebP for browsers that accept it). Other URLs are returned unchanged.
 */
export function resizedImage(url: string, width: number): string {
  const match = SUPABASE_PUBLIC_IMAGE.exec(url);
  if (!match) return url;
  return `${match[1]}/storage/v1/render/image/public/${match[2]}?width=${width}&resize=contain&quality=75`;
}

/** src/srcSet for card-sized images: Unsplash and Supabase photos get smaller variants. */
export function cardImage(url: string): { src: string; srcSet?: string } {
  if (url.includes('unsplash.com')) {
    return {
      src: url.replace(/w=\d+/, 'w=600'),
      srcSet: `${url.replace(/w=\d+/, 'w=400')} 400w, ${url.replace(/w=\d+/, 'w=800')} 800w`,
    };
  }
  if (SUPABASE_PUBLIC_IMAGE.test(url)) {
    return {
      src: resizedImage(url, 600),
      srcSet: `${resizedImage(url, 400)} 400w, ${resizedImage(url, 800)} 800w`,
    };
  }
  return { src: url };
}

/** The small copy of a picture for lists and thumbnails; undefined when there is no picture. */
export const smallImage = (url: string | null | undefined): string | undefined =>
  url ? resizedImage(url, 400) : undefined;

/** How wide the home slides and the event picture are shown, for the browser's choice of size. */
export const HERO_SIZES = '(max-width: 768px) 600px, (max-width: 1200px) 1200px, 100vw';
export const EVENT_PICTURE_SIZES = '(max-width: 1023px) 100vw, 700px';

/** src/srcSet for a large picture (home slides, event page). Other URLs are returned unchanged. */
export function largeImage(url: string): { src: string; srcSet?: string } {
  if (!SUPABASE_PUBLIC_IMAGE.test(url)) return { src: url };
  return {
    src: resizedImage(url, 1200),
    srcSet: [800, 1200, 1600].map((width) => `${resizedImage(url, width)} ${width}w`).join(', '),
  };
}
