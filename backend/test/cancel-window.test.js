const test = require("node:test");
const assert = require("node:assert/strict");
const { cancelWindowInfo, getPaidAt, CANCEL_WINDOW_MS } = require("../utils/cancelWindow");

const paidOrder = (createdAt, extra = {}) => ({
  paymentStatus: "paid",
  events: [{ type: "payment_received", createdAt }],
  ...extra,
});
const t0 = new Date("2026-12-11T10:00:00Z");

test("window is open for 1 hour after payment", () => {
  const order = paidOrder(t0);
  const open = cancelWindowInfo(order, t0.getTime() + 59 * 60 * 1000);
  assert.equal(open.open, true);
  assert.equal(open.msLeft, 60 * 1000);
  assert.equal(open.closesAt.getTime(), t0.getTime() + CANCEL_WINDOW_MS);
});

test("window is closed at and after 1 hour", () => {
  assert.equal(cancelWindowInfo(paidOrder(t0), t0.getTime() + CANCEL_WINDOW_MS).open, false);
  assert.equal(cancelWindowInfo(paidOrder(t0), t0.getTime() + 5 * CANCEL_WINDOW_MS).msLeft, 0);
});

test("unpaid orders are not limited by the window", () => {
  const info = cancelWindowInfo({ paymentStatus: "unpaid", events: [] });
  assert.equal(info.applies, false);
  assert.equal(info.open, true);
});

test("paid order with no payment event counts as closed", () => {
  const info = cancelWindowInfo({ paymentStatus: "paid", events: [] });
  assert.equal(info.open, false);
});

test("the latest payment event sets the time", () => {
  const later = new Date(t0.getTime() + 3600 * 1000);
  const order = { paymentStatus: "paid", events: [
    { type: "payment_received", createdAt: t0 },
    { type: "status_confirmed", createdAt: new Date(t0.getTime() + 999999999) },
    { type: "payment_received", createdAt: later },
  ] };
  assert.equal(getPaidAt(order).getTime(), later.getTime());
});
