const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanDescriptionDoc, applyContentFields } = require("../utils/productContent");

test("keeps headings, lists, bold and safe links", () => {
  const { doc, text, error } = cleanDescriptionDoc({
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Features" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Fast", marks: [{ type: "bold" }] }] }] }] },
      { type: "paragraph", content: [{ type: "text", text: "Site", marks: [{ type: "link", attrs: { href: "https://example.com" } }] }] },
    ],
  });
  assert.equal(error, undefined);
  assert.equal(doc.content.length, 3);
  assert.equal(doc.content[0].attrs.level, 2);
  assert.match(text, /Features/);
});

test("drops scripts, unknown nodes and unsafe links", () => {
  const { doc } = cleanDescriptionDoc({
    type: "doc",
    content: [
      { type: "script", content: [{ type: "text", text: "alert(1)" }] },
      { type: "paragraph", content: [{ type: "text", text: "Click", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }, { type: "bold" }] }] },
    ],
  });
  assert.equal(doc.content.length, 1);
  assert.deepEqual(doc.content[0].content[0].marks, [{ type: "bold" }]);
});

test("empty and invalid input", () => {
  assert.equal(cleanDescriptionDoc(null).doc, null);
  assert.equal(cleanDescriptionDoc({ type: "doc", content: [{ type: "paragraph" }] }).doc, null);
  assert.ok(cleanDescriptionDoc("<script>").error);
});

test("applyContentFields validates lists and specs", () => {
  const ok = { highlights: [" A ", ""], inTheBox: ["Charger"], specs: [{ label: "Screen", value: '6.5"' }] };
  assert.equal(applyContentFields(ok), "");
  assert.deepEqual(ok.highlights, ["A"]);
  assert.ok(applyContentFields({ specs: [{ label: "Screen", value: "" }] }));
  assert.ok(applyContentFields({ highlights: "nope" }));
});

test("a null doc leaves the plain description alone", () => {
  const body = { longDescriptionDoc: null, longDescription: "Old text" };
  assert.equal(applyContentFields(body), "");
  assert.equal(body.longDescription, "Old text");
});

test("sets the plain-text copy from the formatted description", () => {
  const body = { longDescriptionDoc: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] } };
  assert.equal(applyContentFields(body), "");
  assert.equal(body.longDescription, "Hello");
});
