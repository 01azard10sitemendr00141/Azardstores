// Matching for the shop search: each typed word must start a word in the product name, brand,
// category, subcategory, SKU or short description, so "lap" finds "Lenovo Laptop" and "sam a17" finds "Samsung A17".
const MAX_WORDS = 6;
const MAX_WORD_LENGTH = 30;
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

function buildSearchClauses(search) {
  return searchWords(search).map((word) => {
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}]|\\\\n)${escapeRegex(word)}`, "iu");
    return { $or: ["name", "brand", "category", "subcategory", "sku", "description"].map((field) => ({ [field]: pattern })) };
  });
}

// A short, tidy version of a search worth counting as "popular", or "" if it should not be counted.
function normalizeTerm(search) {
  const words = searchWords(search);
  const term = words.join(" ");
  if (term.length < 3 || term.length > 40 || !/\p{L}/u.test(term)) return "";
  return term;
}

module.exports = { searchWords, buildSearchClauses, normalizeTerm };
