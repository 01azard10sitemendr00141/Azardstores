const test = require("node:test");
const assert = require("node:assert/strict");
const { canRecheckQuote, resetRequestForRecheck, MAX_RECHECKS } = require("../utils/quoteRecheck");

const past = new Date(Date.now() - 60_000);
const future = new Date(Date.now() + 60_000);

test("only a finished quote can be rechecked", () => {
  assert.equal(canRecheckQuote({ status: "expired" }), true);
  assert.equal(canRecheckQuote({ status: "released" }), true);
  assert.equal(canRecheckQuote({ status: "quoted", quoteExpiresAt: past }), true);
  assert.equal(canRecheckQuote({ status: "quoted", quoteExpiresAt: future }), false);
  assert.equal(canRecheckQuote({ status: "checking" }), false);
  assert.equal(canRecheckQuote({ status: "cancelled" }), false);
  assert.equal(canRecheckQuote({ status: "converted" }), false);
});

test("rechecks are limited", () => {
  assert.equal(canRecheckQuote({ status: "expired", recheckCount: MAX_RECHECKS }), false);
  assert.equal(canRecheckQuote({ status: "expired", recheckCount: MAX_RECHECKS - 1 }), true);
});

test("a recheck clears every confirmation and goes back to checking", () => {
  const request = {
    status: "expired", quoteExpiresAt: past, quoteExtensionCount: 1, events: [],
    items: [{ confirmedQuantity: 2, confirmedCustomerPrice: 500, supplierUnitCost: 400, transferTimeHours: 3, supplier: "s", confirmedAt: new Date(), confirmedBy: "u" }],
  };
  resetRequestForRecheck(request);
  assert.equal(request.status, "checking");
  assert.equal(request.quoteExpiresAt, null);
  assert.equal(request.recheckCount, 1);
  assert.equal(request.items[0].confirmedQuantity, null);
  assert.equal(request.items[0].confirmedCustomerPrice, null);
  assert.equal(request.events.length, 1);
});
