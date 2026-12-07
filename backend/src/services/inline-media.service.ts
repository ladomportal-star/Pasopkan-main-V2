import { resolveImage, uploadImage } from "./media.service.ts";

/** An embedded image that uploadImage accepts (the formats Storage serves). */
const INLINE_IMAGE = /^data:image\/(png|jpeg|webp);base64,/;

/** True when the JSON value still contains an embedded (base64) image. */
export function hasInlineImages(value: unknown): boolean {
  if (typeof value === "string") return INLINE_IMAGE.test(value);
  if (Array.isArray(value)) return value.some(hasInlineImages);
  if (value && typeof value === "object") return Object.values(value).some(hasInlineImages);
  return false;
}

/**
 * Upload every embedded image in a JSON value to the public bucket and replace it
 * with what `toStored` returns for the new reference. Identical images upload once.
 * Other strings, including unsupported data URLs, are left untouched.
 */
export async function moveInlineImages<T>(
  value: T,
  owner: string,
  toStored: (reference: string) => Promise<string> | string = publicUrl,
): Promise<T> {
  const uploads = new Map<string, Promise<string>>();
  const walk = async (entry: unknown): Promise<unknown> => {
    if (typeof entry === "string") {
      if (!INLINE_IMAGE.test(entry)) return entry;
      let pending = uploads.get(entry);
      if (!pending) {
        pending = uploadImage(owner, entry, "public").then(toStored);
        uploads.set(entry, pending);
      }
      return pending;
    }
    if (Array.isArray(entry)) return Promise.all(entry.map(walk));
    if (entry && typeof entry === "object") {
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(entry)) out[key] = await walk(child);
      return out;
    }
    return entry;
  };
  return (await walk(value)) as T;
}

/** Public-bucket references resolve to a stable URL that browsers and CDNs can cache. */
function publicUrl(reference: string) {
  return resolveImage(undefined, reference);
}
