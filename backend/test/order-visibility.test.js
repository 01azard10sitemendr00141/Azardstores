const test = require("node:test");
const assert = require("node:assert/strict");
const { adminOrdersVisibilityFilter } = require("../utils/orderVisibility");
const { loadingQueueFilter } = require("../utils/loadingQueue");

test("admin order visibility excludes stock requests until checkout is completed", () => {
  assert.deepEqual(adminOrdersVisibilityFilter(), {
    $or: [
      { stockRequest: null },
      { checkoutDetailsCompletedAt: { $ne: null } },
    ],
  });
});

test("loading queue uses the same stock-request visibility rule", () => {
  const filter = loadingQueueFilter(new Date("2026-11-18T12:00:00.000Z"));

  assert.deepEqual(filter.$and[0], adminOrdersVisibilityFilter());
});
