import DOMPurify from "dompurify";

// Organizer-written descriptions are HTML. Sanitize at render time as well as
// on the server, so descriptions saved before server-side cleaning are safe too.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A") {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

const ALLOWED_TAGS = [
  "p", "br", "div", "span", "font", "b", "strong", "i", "em", "u", "s", "strike", "del",
  "ul", "ol", "li", "a", "img", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "hr",
];
const ALLOWED_ATTR = [
  "class", "style", "href", "target", "rel", "src", "alt", "width", "height", "color", "size",
];

export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: /^(?:https?:|mailto:|tel:|data:image\/(?:png|jpe?g|gif|webp);base64,)/i,
  });
}
