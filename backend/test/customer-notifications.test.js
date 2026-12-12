const test = require("node:test");
const assert = require("node:assert/strict");
const { buildNotifications } = require("../utils/customerNotifications");

const now = new Date("2026-12-12T12:00:00Z").getTime();
const at = (minutesAgo) => new Date(now - minutesAgo * 60_000);

test("newest first, only customer-facing events, unread after the seen time", () => {
  const orders = [{ _id: "o1", events: [
    { type: "payment_received", createdAt: at(30) },
    { type: "internal_note", createdAt: at(20) },
    { type: "status_shipped", createdAt: at(5) },
  ] }];
  const requests = [{ _id: "r1", events: [{ type: "quote_issued", createdAt: at(60) }] }];
  const result = buildNotifications({ orders, requests, seenAt: at(45), now });
  assert.deepEqual(result.items.map((i) => i.type), ["status_shipped", "payment_received", "quote_issued"]);
  assert.deepEqual(result.items.map((i) => i.unread), [true, true, false]);
  assert.equal(result.unreadCount, 2);
  assert.equal(result.items[0].kind, "order");
  assert.equal(result.items[2].kind, "stock-request");
});

test("never seen: everything is unread; events older than 30 days are dropped", () => {
  const orders = [{ _id: "o", events: [{ type: "payment_received", createdAt: at(10) }, { type: "payment_received", createdAt: at(60 * 24 * 31) }] }];
  const result = buildNotifications({ orders, requests: [], seenAt: null, now });
  assert.equal(result.items.length, 1);
  assert.equal(result.unreadCount, 1);
});

test("quote events on orders are not repeated (they come from the stock request)", () => {
  const orders = [{ _id: "o", events: [{ type: "quote_issued", createdAt: at(5) }] }];
  assert.equal(buildNotifications({ orders, requests: [], now }).items.length, 0);
});

test("caps the list and ignores bad dates", () => {
  const events = Array.from({ length: 80 }, (_, i) => ({ type: "payment_received", createdAt: at(i + 1) }));
  events.push({ type: "payment_received", createdAt: "nonsense" });
  assert.equal(buildNotifications({ orders: [{ _id: "o", events }], requests: [], now }).items.length, 40);
});
