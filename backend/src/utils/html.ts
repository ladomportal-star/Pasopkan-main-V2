import sanitizeHtml from "sanitize-html";

// Matches what the event rich-text editor can produce: basic formatting,
// colours and font sizes, lists, links and inline images. Anything else —
// scripts, event handlers, iframes, javascript: URLs — is removed.
const textStyle = {
  color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^[a-z]+$/i],
  "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgba?\([\d\s.,%]+\)$/i, /^[a-z]+$/i],
  "font-size": [/^\d+(?:\.\d+)?(?:px|em|rem|%)$/, /^(?:x{0,2}-)?(?:small|medium|large)$/],
  "font-weight": [/^(?:normal|bold|[1-9]00)$/],
  "font-style": [/^(?:normal|italic)$/],
  "text-decoration": [/^[a-z\s-]+$/],
  "text-decoration-line": [/^[a-z\s-]+$/],
  "text-align": [/^(?:left|right|center|justify)$/],
};
const boxStyle = {
  "max-height": [/^\d+(?:\.\d+)?(?:px|%)$/],
  "max-width": [/^\d+(?:\.\d+)?(?:px|%)$/],
  width: [/^\d+(?:\.\d+)?(?:px|%)$/],
  height: [/^(?:auto|\d+(?:\.\d+)?(?:px|%))$/],
};

const options: sanitizeHtml.IOptions = {
  allowedTags: [
    "p",
    "br",
    "div",
    "span",
    "font",
    "b",
    "strong",
    "i",
    "em",
    "u",
    "s",
    "strike",
    "del",
    "ul",
    "ol",
    "li",
    "a",
    "img",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "blockquote",
    "hr",
  ],
  allowedAttributes: {
    "*": ["class", "style"],
    a: ["href", "target", "rel"],
    img: ["src", "alt", "width", "height"],
    font: ["color", "size"],
  },
  allowedStyles: { "*": { ...textStyle, ...boxStyle } },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: { img: ["http", "https", "data"] },
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, target: "_blank", rel: "noopener noreferrer" },
    }),
  },
  exclusiveFilter: (frame) =>
    frame.tag === "img" &&
    /^data:/i.test(frame.attribs.src ?? "") &&
    !/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(frame.attribs.src ?? ""),
};

/** Clean organizer-supplied rich text before it is stored or shown to anyone. */
export function sanitizeRichText(html: string): string;
export function sanitizeRichText(html: string | null | undefined): string | null | undefined;
export function sanitizeRichText(html: string | null | undefined) {
  if (typeof html !== "string") return html;
  return sanitizeHtml(html, options);
}

/**
 * True when rich text holds at least one letter or number a person can read. An empty editor
 * box, blank lines, dots and pictures alone do not count. The form uses the same rule in
 * frontend/src/lib/hasWrittenText.ts.
 */
export function hasWrittenText(html: string | null | undefined): boolean {
  if (!html) return false;
  const text = sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} });
  return /[\p{L}\p{N}]/u.test(text.replace(/&#?\w+;/g, " "));
}
