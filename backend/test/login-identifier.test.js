const test = require("node:test");
const assert = require("node:assert/strict");
const { parseIdentifier } = require("../utils/identifier");
const { ensureUserIndexes, NEW_INDEX } = require("../utils/userIndexes");

test("identifier: phone formats all become 2547XXXXXXXX", () => {
  for (const raw of ["0712345678", "+254712345678", "254 712 345 678", "0112345678", "712345678"]) {
    const parsed = parseIdentifier(raw);
    assert.equal(parsed?.type, "phone", raw);
    assert.match(parsed.value, /^254[17]\d{8}$/);
  }
});

test("identifier: emails are lower-cased and trimmed", () => {
  assert.deepEqual(parseIdentifier("  Jane@Example.COM "), { type: "email", value: "jane@example.com" });
});

test("identifier: rejects junk, short numbers, bad emails, non-Kenyan numbers", () => {
  for (const raw of ["", "   ", null, undefined, "abc", "12345", "jane@", "@x.com", "+14155550123", "0212345678", "a".repeat(300)]) {
    assert.equal(parseIdentifier(raw), null, String(raw));
  }
});

function fakeUser(existing) {
  const calls = [];
  return {
    calls,
    collection: {
      indexes: async () => existing,
      dropIndex: async (name) => calls.push(["drop", name]),
      createIndex: async (keys, options) => calls.push(["create", keys, options]),
    },
  };
}

test("user indexes: replaces the old plain unique email index", async () => {
  const user = fakeUser([{ name: "email_1", key: { email: 1 }, unique: true }]);
  await ensureUserIndexes(user);
  assert.deepEqual(user.calls[0], ["drop", "email_1"]);
  assert.equal(user.calls[1][2].name, NEW_INDEX);
  assert.equal(user.calls[1][2].unique, true);
  assert.ok(user.calls[1][2].partialFilterExpression.email);
});

test("user indexes: does not drop again once the partial index exists", async () => {
  const user = fakeUser([{ name: NEW_INDEX, key: { email: 1 }, unique: true, partialFilterExpression: {} }]);
  await ensureUserIndexes(user);
  assert.equal(user.calls.filter((c) => c[0] === "drop").length, 0);
});
