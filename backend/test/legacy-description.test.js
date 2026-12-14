const test = require("node:test");
const assert = require("node:assert/strict");
const { formatLegacyDescription, withFormattedContent } = require("../utils/legacyDescription");

const first = "Key Features \n \n RAM: 8GB \n Internal Storage: 256gb \n Display: 6.7-inch, Super AMOLED \n Operating System: Android 14, up to 6 major Android upgrades, One UI 6.1 \n Chipset: Exynos 1330 (5 nm) or Mediatek Dimensity 6300 (6 nm) \n Connectivity: 4G, Bluetooth 5.3, NFC, GPS, Wi-Fi \n";

test("key features become a heading and a bulleted list with bold labels", () => {
  const { doc, specs, inTheBox } = formatLegacyDescription(first);
  assert.equal(doc.content[0].type, "heading");
  assert.equal(doc.content[0].content[0].text, "Key features");
  const list = doc.content[1];
  assert.equal(list.type, "bulletList");
  assert.equal(list.content.length, 6);
  const firstItem = list.content[0].content[0].content;
  assert.equal(firstItem[0].text, "RAM:");
  assert.deepEqual(firstItem[0].marks, [{ type: "bold" }]);
  assert.equal(firstItem[1].text, " 8GB");
  assert.deepEqual([specs, inTheBox], [[], []]);
});

const second = "\n \n \n Specifications \n \n \n \n \n \n \n Key Features \n \n \n RAM: 8GB \n Internal Storage: 256gb \n Display: 6.7-inch, Super AMOLED \n Operating System: Android 14, up to 6 major Android upgrades, One UI 6.1 \n Chipset: Exynos 1330 (5 nm) or Mediatek Dimensity 6300 (6 nm) \n Connectivity: 4G, Bluetooth 5.3, NFC, GPS, Wi-Fi \n \n \n \n Weight (kg) : 0.179 \n \n \n \n \n \n What’s in the box \n \n \nSAMSUNG A17 \n \n \n \n \n \n \n \n Specifications \n \n SKU : SA948MP5X84S4NAFAMZ \n GTIN Barcode : 04050747621248 \n Model : A17 \n Weight (kg) : 0.945 \n Warranty Address : Jamia Mosque,Nairobi Cbd \n \n \n \n";

test("a messy marketplace description is sorted into sections", () => {
  const { doc, specs, inTheBox } = formatLegacyDescription(second);
  assert.equal(doc.content.length, 2); // heading + list of six features
  assert.equal(doc.content[1].content.length, 6);
  assert.deepEqual(inTheBox, ["SAMSUNG A17"]);
  assert.deepEqual(specs.map((s) => s.label), ["Weight (kg)", "Model", "Warranty Address"]);
  assert.equal(specs[0].value, "0.179"); // the first weight wins
  assert.ok(!specs.some((s) => /sku|gtin/i.test(s.label)));
});

test("plain sentences stay paragraphs and colons in sentences are tolerated", () => {
  const { doc } = formatLegacyDescription("A great phone for everyday use.\nSee https://example.com for more");
  assert.equal(doc.content.length, 2);
  assert.equal(doc.content[0].type, "paragraph");
});

test("withFormattedContent never overwrites written content", () => {
  const written = { longDescription: first, specs: [{ label: "A", value: "B" }] };
  assert.equal(withFormattedContent({ ...written }).longDescriptionDoc, undefined);
  const plain = withFormattedContent({ longDescription: first });
  assert.ok(plain.longDescriptionDoc);
  assert.deepEqual(withFormattedContent({ longDescription: "" }), { longDescription: "" });
});

test("empty input", () => {
  assert.deepEqual(formatLegacyDescription("  \n \n"), { doc: null, specs: [], inTheBox: [] });
});
