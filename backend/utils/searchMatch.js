// Matching for the shop search. Every typed word has to be found somewhere in the product (name, brand,
// category, subcategory, SKU, short and long description, highlights), so "lap" finds "Lenovo Laptop",
// "sam a17" finds "Samsung A17", and a long description that mentions "laptop" counts too.
// Words of 3+ letters match anywhere inside a word; 1-2 letter words must start a word (so "tv" does not hit "button").
const MAX_WORDS = 6;
const MAX_WORD_LENGTH = 30;
const FIELDS = ["name", "brand", "category", "subcategory", "sku", "description", "longDescription", "highlights"];
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function searchWords(search) {
  return String(search || "")
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean)
    .slice(0, MAX_WORDS)
    .map((word) => word.slice(0, MAX_WORD_LENGTH));
}

function wordPattern(word) {
  const body = escapeRegex(word);
  // A typed backslash-n (two characters) in old descriptions counts as a line break.
  return word.length >= 3 ? new RegExp(body, "iu") : new RegExp(`(^|[^\\p{L}\\p{N}]|\\\\n)${body}`, "iu");
}

function buildSearchClauses(search) {
  return searchWords(search).map((word) => {
    const pattern = wordPattern(word);
    return { $or: FIELDS.map((field) => ({ [field]: pattern })) };
  });
}

// Higher is a better match: the name first, then brand/category/SKU, then descriptions.
function scoreProduct(product, search) {
  const words = searchWords(search);
  if (!words.length) return 0;
  const name = String(product.name || "").toLowerCase();
  const tags = [product.brand, product.category, product.subcategory, product.sku].map((v) => String(v || "").toLowerCase());
  const phrase = words.join(" ");
  let score = name === phrase ? 200 : name.startsWith(phrase) ? 120 : name.includes(phrase) ? 80 : 0;
  for (const word of words) {
    const startsWord = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegex(word)}`, "u");
    if (startsWord.test(name)) score += 30;
    else if (name.includes(word)) score += 18;
    else if (tags.some((tag) => tag.includes(word))) score += 12;
    else score += 4;
  }
  return score;
}

// A short, tidy version of a search worth counting as "popular", or "" if it should not be counted.
function normalizeTerm(search) {
  const words = searchWords(search);
  const term = words.join(" ");
  if (term.length < 3 || term.length > 40 || !/\p{L}/u.test(term)) return "";
  return term;
}

// The words shoppers can usefully search for (from names, brands, categories), most common first, for spelling help.
function collectSearchWords(products, limit = 1500) {
  const counts = new Map();
  for (const product of products) {
    const seen = new Set();
    for (const text of [product.name, product.brand, product.category, product.subcategory]) {
      for (const word of searchWords(text)) {
        if (word.length >= 3 && /\p{L}{3}/u.test(word) && !seen.has(word)) { seen.add(word); counts.set(word, (counts.get(word) || 0) + 1); }
      }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([word]) => word);
}

module.exports = { searchWords, buildSearchClauses, scoreProduct, normalizeTerm, collectSearchWords, SEARCH_FIELDS: FIELDS };
