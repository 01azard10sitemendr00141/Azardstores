// Turns an old plain-text product description (often pasted from a supplier or marketplace,
// full of blank lines and "Label : value" rows) into sections: a formatted description,
// a specifications table and a "what's in the box" list.
const { cleanDescriptionDoc } = require("./productContent");

const HEADINGS = [
  [/^(key )?features?( (and|&) benefits)?$/i, "features", "Key features"],
  [/^(technical )?specifications?$|^specs$|^technical details$|^product details$/i, "specs", "Specifications"],
  [/^what['’`]?s in the box$|^in the box$|^box contents?$|^package contents?$|^what you get$|^included in the box$/i, "box", "What’s in the box"],
  [/^(product )?description$|^overview$|^about( this (item|product))?$/i, "about", "About this product"],
  [/^warranty( information| details)?$/i, "other", "Warranty"],
  [/^(care|how to use|usage|important notes?|notes?|delivery|returns?)( instructions)?$/i, "other", null],
];

// Rows that belong in a specifications table even if they sit among the features.
const SPEC_LABEL = /^(weight|model|warranty|dimensions?|size|colou?r|material|brand|capacity|volume)\b/i;
// Marketplace bookkeeping a shopper does not need to see.
const HIDDEN_LABEL = /^(sku|gtin|ean|upc|mpn|asin|barcode|gtin barcode|product id|item id)\b/i;

const clean = (line) => String(line).replace(/[ ​]/g, " ").replace(/\s+/g, " ").trim();

function headingOf(line) {
  const text = line.replace(/[:：]\s*$/, "").trim();
  if (!text || text.length > 40) return null;
  for (const [pattern, kind, title] of HEADINGS) {
    if (pattern.test(text)) return { kind, title: title || text.charAt(0).toUpperCase() + text.slice(1).toLowerCase() };
  }
  return null;
}

function pairOf(line) {
  const match = line.match(/^([^:：]{1,45}?)\s*[:：]\s*(\S.*)$/);
  if (!match) return null;
  const label = match[1].trim();
  const value = match[2].trim();
  if (/^\d+$/.test(label) || /\/\//.test(label) || label.split(" ").length > 6) return null;
  if (/^https?$/i.test(label)) return null;
  return { label, value };
}

const text = (value, marks) => (marks ? { type: "text", text: value, marks } : { type: "text", text: value });
const bullet = (children) => ({ type: "listItem", content: [{ type: "paragraph", content: children }] });

function formatLegacyDescription(input) {
  const raw = typeof input === "string" ? input : "";
  const lines = raw.split(/\r?\n/).map(clean).filter(Boolean);
  if (!lines.length) return { doc: null, specs: [], inTheBox: [] };

  const content = [];
  const specs = [];
  const inTheBox = [];
  const seenSpec = new Set();
  const seenBox = new Set();
  const seenHeading = new Set();
  let section = { kind: "intro", title: null };
  let headingPending = false;
  let list = null; // bullet list being built

  function closeList() { list = null; }
  function openSection(next) {
    closeList();
    section = next;
    headingPending = Boolean(next.title) && next.kind !== "specs" && next.kind !== "box";
  }
  function emitHeadingIfNeeded() {
    if (!headingPending) return;
    headingPending = false;
    if (seenHeading.has(section.title)) return;
    seenHeading.add(section.title);
    closeList();
    content.push({ type: "heading", attrs: { level: 2 }, content: [text(section.title)] });
  }
  function addSpec(label, value) {
    const key = label.toLowerCase();
    if (HIDDEN_LABEL.test(label) || seenSpec.has(key)) return;
    seenSpec.add(key);
    specs.push({ label, value });
  }
  function addBullet(children) {
    emitHeadingIfNeeded();
    if (!list) {
      list = { type: "bulletList", content: [] };
      content.push(list);
    }
    list.content.push(bullet(children));
  }
  function addParagraph(value) {
    emitHeadingIfNeeded();
    closeList();
    content.push({ type: "paragraph", content: [text(value)] });
  }

  for (const line of lines) {
    const heading = headingOf(line);
    if (heading) { openSection(heading); continue; }

    if (section.kind === "box") {
      const key = line.toLowerCase();
      if (!seenBox.has(key)) { seenBox.add(key); inTheBox.push(line); }
      continue;
    }

    const pair = pairOf(line);
    if (section.kind === "specs") {
      if (pair) addSpec(pair.label, pair.value);
      else addParagraph(line);
      continue;
    }

    if (pair && (SPEC_LABEL.test(pair.label) || HIDDEN_LABEL.test(pair.label))) { addSpec(pair.label, pair.value); continue; }
    if (pair) addBullet([text(`${pair.label}:`, [{ type: "bold" }]), text(` ${pair.value}`)]);
    else if (section.kind === "features" || section.kind === "other") addBullet([text(line)]);
    else addParagraph(line);
  }

  const { doc } = content.length ? cleanDescriptionDoc({ type: "doc", content }) : { doc: null };
  return { doc: doc || null, specs: specs.slice(0, 40), inTheBox: inTheBox.slice(0, 25) };
}

// Fills in sections for a product that only has an old plain description. Never overwrites content
// an admin has already written. Returns the same object.
function withFormattedContent(product) {
  if (!product || typeof product !== "object") return product;
  const hasStructure = product.longDescriptionDoc || (product.specs && product.specs.length) || (product.inTheBox && product.inTheBox.length);
  if (hasStructure || !product.longDescription) return product;
  const { doc, specs, inTheBox } = formatLegacyDescription(product.longDescription);
  if (doc) product.longDescriptionDoc = doc;
  if (specs.length) product.specs = specs;
  if (inTheBox.length) product.inTheBox = inTheBox;
  return product;
}

module.exports = { formatLegacyDescription, withFormattedContent };
