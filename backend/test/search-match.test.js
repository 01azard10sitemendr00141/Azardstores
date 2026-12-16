const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSearchClauses, normalizeTerm, searchWords } = require("../utils/searchMatch");

const matches = (clauses, doc) => clauses.every((clause) => clause.$or.some((c) => {
  const [field, pattern] = Object.entries(c)[0];
  return pattern.test(doc[field] || "");
}));

test("part of a word finds the product", () => {
  const doc = { name: "Lenovo ThinkPad Laptop", brand: "Lenovo", category: "Computers" };
  assert.ok(matches(buildSearchClauses("lap"), doc));
  assert.ok(matches(buildSearchClauses("LENO thinkp"), doc));
  assert.ok(!matches(buildSearchClauses("top"), doc)); // must start a word, not sit inside one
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
  assert.ok(!matches(buildSearchClauses("top"), doc));
});
