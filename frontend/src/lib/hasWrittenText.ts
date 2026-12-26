/**
 * True when rich text holds at least one letter or number a person can read. An empty editor
 * box, blank lines, dots and pictures alone do not count. The server uses the same rule in
 * backend/src/utils/html.ts.
 */
export function hasWrittenText(html: string | null | undefined): boolean {
  if (!html) return false;
  const text = html.replace(/<[^>]*>/g, " ").replace(/&#?\w+;/g, " ");
  return /[\p{L}\p{N}]/u.test(text);
}
