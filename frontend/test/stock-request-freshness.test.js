import test from "node:test";
import assert from "node:assert/strict";
import {
  isStockConfirmationFresh,
  STOCK_CONFIRMATION_MAX_AGE_MS,
} from "../src/utils/stockRequestFreshness.js";

test("stock confirmations stay fresh through two hours, but not after", () => {
  const now = new Date("2026-11-26T12:00:00.000Z");
  assert.equal(STOCK_CONFIRMATION_MAX_AGE_MS, 2 * 60 * 60 * 1000);
  assert.equal(isStockConfirmationFresh({
    confirmedAt: new Date(now.getTime() - STOCK_CONFIRMATION_MAX_AGE_MS),
  }, now), true);
  assert.equal(isStockConfirmationFresh({
    confirmedAt: new Date(now.getTime() - STOCK_CONFIRMATION_MAX_AGE_MS - 1),
  }, now), false);
});

test("missing, invalid, and future confirmation times are not fresh", () => {
  const now = new Date("2026-11-26T12:00:00.000Z");
  assert.equal(isStockConfirmationFresh({}, now), false);
  assert.equal(isStockConfirmationFresh({ confirmedAt: "not-a-date" }, now), false);
  assert.equal(isStockConfirmationFresh({
    confirmedAt: new Date(now.getTime() + 1),
  }, now), false);
});
