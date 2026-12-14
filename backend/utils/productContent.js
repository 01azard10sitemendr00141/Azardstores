// Formatted product content written in the admin editor.
// The description is stored as editor JSON (never raw HTML), and only these
// building blocks are accepted, so nothing a person pastes can run code on the site.

const BLOCK_NODES = new Set(["paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "horizontalRule"]);
const MARKS = new Set(["bold", "italic", "underline", "link"]);
const MAX_DEPTH = 6;
const MAX_NODES = 2000;
const MAX_TEXT = 20000;

function safeHref(value) {
  const href = String(value || "").trim();
  if (!href || href.length > 500) return "";
  if (/^https:\/\//i.test(href) || /^mailto:/i.test(href) || /^tel:/i.test(href)) return href;
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  return "";
}

function cleanMarks(marks) {
  if (!Array.isArray(marks)) return undefined;
  const out = [];
  for (const mark of marks) {
    if (!mark || !MARKS.has(mark.type)) continue;
    if (mark.type === "link") {
      const href = safeHref(mark.attrs?.href);
      if (href) out.push({ type: "link", attrs: { href } });
    } else {
      out.push({ type: mark.type });
    }
  }
  return out.length ? out : undefined;
}

function cleanNode(node, depth, state) {
  if (!node || typeof node !== "object" || depth > MAX_DEPTH) return null;
  if (++state.count > MAX_NODES) throw new Error("This description is too long or too complicated.");
  if (node.type === "text") {
    const text = typeof node.text === "string" ? node.text : "";
    if (!text) return null;
    state.chars += text.length;
    if (state.chars > MAX_TEXT) throw new Error("The description is too long.");
    const marks = cleanMarks(node.marks);
    return marks ? { type: "text", text, marks } : { type: "text", text };
  }
  if (node.type === "hardBreak") return { type: "hardBreak" };
  if (!BLOCK_NODES.has(node.type)) return null;
  const clean = { type: node.type };
  if (node.type === "heading") clean.attrs = { level: Number(node.attrs?.level) === 3 ? 3 : 2 };
  if (node.type === "horizontalRule") return clean;
  const children = Array.isArray(node.content) ? node.content.map((child) => cleanNode(child, depth + 1, state)).filter(Boolean) : [];
  if (children.length) clean.content = children;
  return clean;
}

function plainText(node) {
  if (!node) return "";
  if (node.type === "text") return node.text;
  if (node.type === "hardBreak") return "\n";
  const inner = (node.content || []).map(plainText);
  if (["paragraph", "heading", "listItem", "blockquote"].includes(node.type)) return `${inner.join("")}\n`;
  return inner.join("");
}

// Returns { doc, text } (doc null when empty) or { error }.
function cleanDescriptionDoc(input) {
  if (input === null || input === undefined || input === "") return { doc: null, text: "" };
  if (typeof input !== "object" || Array.isArray(input) || input.type !== "doc") return { error: "The description format is not valid." };
  try {
    const content = (Array.isArray(input.content) ? input.content : []).map((child) => cleanNode(child, 1, { count: 0, chars: 0 })).filter(Boolean);
    const doc = { type: "doc", content };
    const text = plainText(doc).replace(/\n{3,}/g, "\n\n").trim();
    if (!text && !content.some((node) => node.type === "horizontalRule")) return { doc: null, text: "" };
    return { doc, text };
  } catch (err) {
    return { error: err.message };
  }
}

function cleanList(input, label, maxItems, maxLength) {
  if (input === undefined) return { value: undefined };
  if (!Array.isArray(input)) return { error: `${label} must be a list.` };
  const out = [];
  for (const entry of input) {
    const text = typeof entry === "string" ? entry.trim() : "";
    if (!text) continue;
    if (text.length > maxLength) return { error: `Each item in ${label} must be ${maxLength} characters or fewer.` };
    out.push(text);
  }
  if (out.length > maxItems) return { error: `${label} can have up to ${maxItems} items.` };
  return { value: out };
}

function cleanSpecs(input) {
  if (input === undefined) return { value: undefined };
  if (!Array.isArray(input)) return { error: "Specifications must be a list." };
  const out = [];
  for (const row of input) {
    const label = typeof row?.label === "string" ? row.label.trim() : "";
    const value = typeof row?.value === "string" ? row.value.trim() : "";
    if (!label && !value) continue;
    if (!label || !value) return { error: "Each specification needs both a name and a value." };
    if (label.length > 60 || value.length > 200) return { error: "A specification name is up to 60 characters and its value up to 200." };
    out.push({ label, value });
  }
  if (out.length > 40) return { error: "Specifications can have up to 40 rows." };
  return { value: out };
}

// Applies the formatted-content fields of a request body in place. Returns an error message or "".
function applyContentFields(target) {
  if (target.longDescriptionDoc !== undefined) {
    const { doc, text, error } = cleanDescriptionDoc(target.longDescriptionDoc);
    if (error) return error;
    target.longDescriptionDoc = doc;
    // Keep the plain-text copy in step: search, SEO and older screens read it.
    // With no formatted doc, the plain text the form sent (old or cleared) stands as it is.
    if (doc) target.longDescription = text;
  }
  for (const [key, label, max, len] of [["highlights", "Highlights", 12, 200], ["inTheBox", "What's in the box", 25, 120]]) {
    if (target[key] === undefined) continue;
    const { value, error } = cleanList(target[key], label, max, len);
    if (error) return error;
    target[key] = value;
  }
  if (target.specs !== undefined) {
    const { value, error } = cleanSpecs(target.specs);
    if (error) return error;
    target.specs = value;
  }
  return "";
}

module.exports = { cleanDescriptionDoc, applyContentFields, safeHref };
