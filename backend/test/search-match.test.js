const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSearchClauses, normalizeTerm, searchWords, scoreProduct, collectSearchWords } = require("../utils/searchMatch");

const matches = (clauses, doc) => clauses.every((clause) => clause.$or.some((c) => {
  const [field, pattern] = Object.entries(c)[0];
  return pattern.test(doc[field] || "");
}));

test("part of a word finds the product", () => {
  const doc = { name: "Lenovo ThinkPad Laptop", brand: "Lenovo", category: "Computers" };
  assert.ok(matches(buildSearchClauses("lap"), doc));
  assert.ok(matches(buildSearchClauses("LENO thinkp"), doc));
  assert.ok(matches(buildSearchClauses("top"), doc)); // 3+ letters match inside a word too
  assert.ok(!matches(buildSearchClauses("tv"), { name: "Power button" })); // 1-2 letter words must start a word
  assert.ok(!matches(buildSearchClauses("lap phone"), doc));
});

test("the short description counts too", () => {
  const doc = { name: "Lenovo x13 core i5", brand: "Lenovo", description: "Compact, lightweight 13.3 business laptop" };
  assert.ok(matches(buildSearchClauses("lap"), doc));
  assert.ok(matches(buildSearchClauses("lenovo laptop"), doc));
});

test("special characters are treated as plain text", () => {
  assert.doesNotThrow(() => buildSearchClauses("(((.*+?"));
  assert.equal(buildSearchClauses("   ").length, 0);
});

test("popular-search terms are tidy", () => {
  assert.equal(normalizeTerm("  Samsung   A17 "), "samsung a17");
  assert.equal(normalizeTerm("ab"), "");
  assert.equal(normalizeTerm("12345"), "");
  assert.deepEqual(searchWords("a b c d e f g h"), ["a", "b", "c", "d", "e", "f"]);
});

test("a typed backslash-n in a description is a line break, not part of the word", () => {
  const doc = { name: "Lenovo x13", description: "Business use\\nLaptop with 16GB RAM" };
  assert.ok(matches(buildSearchClauses("lap"), doc));
  assert.ok(matches(buildSearchClauses("tv"), { name: "Smart TV", description: "x" }));
});

test("the long description and highlights count", () => {
  assert.ok(matches(buildSearchClauses("laptop"), { name: "Lenovo x13", longDescription: "A thin laptop for work" }));
  assert.ok(matches(buildSearchClauses("backlit"), { name: "Lenovo x13", highlights: ["Backlit keyboard"] }));
});

test("name matches rank above description matches", () => {
  const byName = scoreProduct({ name: "Dell Laptop 15" }, "lap");
  const byDescription = scoreProduct({ name: "Laptop bag", description: "" }, "lap");
  const onlyDescription = scoreProduct({ name: "Lenovo x13", description: "business laptop" }, "lap");
  assert.ok(byName > onlyDescription && byDescription > onlyDescription);
});

test("spelling-help words come from names, most common first", () => {
  const words = collectSearchWords([
    { name: "Samsung Galaxy A17", brand: "Samsung", category: "Phones" },
    { name: "Samsung TV 43 inch", brand: "Samsung", category: "Televisions" },
  ]);
  assert.equal(words[0], "samsung");
  assert.ok(words.includes("galaxy") && words.includes("phones"));
  assert.ok(!words.includes("a17") && !words.includes("43"));
});
