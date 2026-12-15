// Turns an old plain-text product description (often pasted from a supplier or marketplace,
// full of blank lines and "Label : value" rows) into sections: a formatted description,
// a specifications table and a "what's in the box" list.
const { cleanDescriptionDoc } = require("./productContent");

const HEADINGS = [
  [/^(key )?features?( (and|&) benefits)?$/i, "features", "Key features"],
  [/^(technical |tech )?specifications?$|^(tech )?specs$|^technical details$|^product details$/i, "specs", "Specifications"],
  [/^what['’`]?s in the box$|^in the box$|^box contents?$|^package contents?$|^what you get$|^included in the box$/i, "box", "What’s in the box"],
  [/^(product )?description$|^overview$|^about( this (item|product))?$/i, "about", "About this product"],
  [/^warranty( information| details)?$/i, "other", "Warranty"],
  [/^(care|how to use|usage|important notes?|notes?|delivery|returns?)( instructions)?$/i, "other", null],
];

// Rows that belong in a specifications table even if they sit among the features.
const SPEC_LABEL = /^(weight|model|warranty|dimensions?|size|colou?r|material|brand|capacity|volume)\b/i;
// Marketplace bookkeeping a shopper does not need to see.
const HIDDEN_LABEL = /^(sku|gtin|ean|upc|mpn|asin|barcode|gtin barcode|product id|item id)\b/i;

// Some imported descriptions contain the two characters backslash + n instead of real line breaks.
const unescapeBreaks = (value) => String(value || "").replace(/\\r\\n|\\n|\\r|\\t/g, "\n");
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

const isAllCaps = (line) => /[A-Z]/.test(line) && line === line.toUpperCase() && line.length <= 40 && !/[:.]$/.test(line);
const isLabelish = (line) => line.length <= 32 && line.split(" ").length <= 4 && !/[.:;]$/.test(line) && !isAllCaps(line);

// "Processor" on one line, its value on the following lines (no colon). Returns rows, or null when the
// text does not look like that style.
function labelBlocks(rawLines) {
  // groups of consecutive non-empty lines, split by blank lines
  const groups = [];
  let current = [];
  for (const line of rawLines) {
    if (!line) { if (current.length) groups.push(current); current = []; } else current.push(line);
  }
  if (current.length) groups.push(current);
  const rows = [];
  const leftovers = [];
  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i];
    if (group.length === 1 && isAllCaps(group[0])) continue; // a group title such as PERFORMANCE
    if (group.length === 1 && isLabelish(group[0]) && groups[i + 1] && !(groups[i + 1].length === 1 && isAllCaps(groups[i + 1][0]))) {
      rows.push({ label: group[0], value: groups[i + 1].join("; ") });
      i += 1;
      continue;
    }
    if (group.length > 1 && isLabelish(group[0]) && group.slice(1).some((line) => line.length > 32)) {
      rows.push({ label: group[0], value: group.slice(1).join("; ") });
      continue;
    }
    leftovers.push(...group);
  }
  return { rows, leftovers };
}

function formatLegacyDescription(input) {
  const raw = unescapeBreaks(typeof input === "string" ? input : "");
  const rawLines = raw.split(/\r?\n/).map(clean);
  const lines = rawLines.filter(Boolean);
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

  // In a specifications section, gather its lines (blank lines kept) and read them together.
  let specLines = [];
  function flushSpecs() {
    if (!specLines.length) return;
    const pairsLines = specLines.filter((l) => l && pairOf(l));
    if (pairsLines.length >= Math.max(1, specLines.filter(Boolean).length / 2)) {
      for (const l of specLines) {
        if (!l) continue;
        const pr = pairOf(l);
        if (pr) addSpec(pr.label, pr.value); else addParagraph(l);
      }
    } else {
      const { rows, leftovers } = labelBlocks(specLines);
      rows.forEach((r) => addSpec(r.label, r.value));
      leftovers.forEach((l) => addParagraph(l));
    }
    specLines = [];
  }

  for (let index = 0; index < rawLines.length; index += 1) {
    const line = rawLines[index];
    if (section.kind === "specs" && (!line || !headingOf(line))) { specLines.push(line); continue; }
    if (!line) continue;
    const heading = headingOf(line);
    if (heading) { flushSpecs(); openSection(heading); continue; }

    if (section.kind === "box") {
      const key = line.toLowerCase();
      if (!seenBox.has(key)) { seenBox.add(key); inTheBox.push(line); }
      continue;
    }

    const pair = pairOf(line);

    if (pair && (SPEC_LABEL.test(pair.label) || HIDDEN_LABEL.test(pair.label))) { addSpec(pair.label, pair.value); continue; }
    if (pair) addBullet([text(`${pair.label}:`, [{ type: "bold" }]), text(` ${pair.value}`)]);
    else if (section.kind === "features" || section.kind === "other") addBullet([text(line)]);
    else addParagraph(line);
  }

  flushSpecs();
  const { doc } = content.length ? cleanDescriptionDoc({ type: "doc", content }) : { doc: null };
  return { doc: doc || null, specs: specs.slice(0, 40), inTheBox: inTheBox.slice(0, 25) };
}

// Fills in sections for a product that only has an old plain description. Never overwrites content
// an admin has already written. Returns the same object.
function cleanShortDescription(value) {
  const text = unescapeBreaks(value);
  if (text === String(value || "")) return null; // nothing to fix
  return text.split(/\r?\n/).map(clean).filter(Boolean).join("\n");
}

function withFormattedContent(product) {
  if (!product || typeof product !== "object") return product;
  const shortFixed = cleanShortDescription(product.description);
  if (shortFixed !== null) product.description = shortFixed;
  const hasStructure = product.longDescriptionDoc || (product.specs && product.specs.length) || (product.inTheBox && product.inTheBox.length);
  if (hasStructure || !product.longDescription) return product;
  const { doc, specs, inTheBox } = formatLegacyDescription(product.longDescription);
  if (doc) product.longDescriptionDoc = doc;
  if (specs.length) product.specs = specs;
  if (inTheBox.length) product.inTheBox = inTheBox;
  return product;
}

// On save: a product whose description was only typed or imported as plain text gets its sections
// sorted automatically. Only acts when the form clearly sent "no formatted content yet".
function autoFillContent(target, { isCreate = false } = {}) {
  if (!target || typeof target.longDescription !== "string" || !target.longDescription.trim()) return target;
  if (target.longDescriptionDoc) return target;
  const noDoc = target.longDescriptionDoc === null || (isCreate && target.longDescriptionDoc === undefined);
  const noSpecs = isCreate ? !target.specs?.length : Array.isArray(target.specs) && target.specs.length === 0;
  const noBox = isCreate ? !target.inTheBox?.length : Array.isArray(target.inTheBox) && target.inTheBox.length === 0;
  if (!noDoc || !noSpecs || !noBox) return target;
  const { doc, specs, inTheBox } = formatLegacyDescription(target.longDescription);
  if (doc) target.longDescriptionDoc = doc;
  if (specs.length) target.specs = specs;
  if (inTheBox.length) target.inTheBox = inTheBox;
  return target;
}

module.exports = { formatLegacyDescription, withFormattedContent, cleanShortDescription, autoFillContent };
