const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const mongoose = require("mongoose");
const stockRequestsRouter = require("../routes/stockRequests");
const StockRequest = require("../models/StockRequest");
const {
  QUOTE_VALIDITY_MS,
  quoteExpiryFrom,
  validateSetAsideQuantity,
  canExtendQuote,
  STOCK_CONFIRMATION_MAX_AGE_MS,
  stockRequestItemConfirmationIsFresh,
  staleAvailableStockItems,
  resetStaleAvailableItems,
  reconcileStockRequest,
  stockRequestItemAvailability,
  stockRequestProgress,
  stockRequestQuoteItems,
  stockRequestCanCancel,
  stockRequestBelongsToUser,
  buildExpiredQuoteRecheckUpdate,
  buildExpiredQuoteRefreshRequestUpdate,
  validateHeldStockRelease,
} = require("../utils/stockRequest");

test("a quote is valid for exactly 12 hours", () => {
  const now = new Date("2026-11-18T12:00:00.000Z");
  assert.equal(QUOTE_VALIDITY_MS, 12 * 60 * 60 * 1000);
  assert.equal(quoteExpiryFrom(now).toISOString(), "2026-11-19T00:00:00.000Z");
});

test("set-aside quantity must exactly match the requested quantity", () => {
  assert.equal(validateSetAsideQuantity(3, 3), 3);
  assert.throws(() => validateSetAsideQuantity(3, 2), { statusCode: 400 });
  assert.throws(() => validateSetAsideQuantity(3, 4), { statusCode: 400 });
});

test("only an active quote without a prior extension can be extended", () => {
  const now = new Date("2026-11-18T12:00:00.000Z");
  assert.equal(canExtendQuote({
    status: "quoted",
    quoteExtensionCount: 0,
    quoteExpiresAt: new Date("2026-11-18T15:00:00.000Z"),
  }, now), true);
  assert.equal(canExtendQuote({
    status: "quoted",
    quoteExtensionCount: 1,
    quoteExpiresAt: new Date("2026-11-18T15:00:00.000Z"),
  }, now), false);
  assert.equal(canExtendQuote({
    status: "expired",
    quoteExtensionCount: 0,
    quoteExpiresAt: new Date("2026-11-18T15:00:00.000Z"),
  }, now), false);
});

test("stock confirmations are fresh through two hours and stale afterward", () => {
  const now = new Date("2026-11-18T12:00:00.000Z");
  assert.equal(STOCK_CONFIRMATION_MAX_AGE_MS, 2 * 60 * 60 * 1000);
  assert.equal(stockRequestItemConfirmationIsFresh({
    availabilityStatus: "available",
    confirmedAt: new Date(now.getTime() - STOCK_CONFIRMATION_MAX_AGE_MS),
  }, now), true);
  assert.equal(stockRequestItemConfirmationIsFresh({
    availabilityStatus: "available",
    confirmedAt: new Date(now.getTime() - STOCK_CONFIRMATION_MAX_AGE_MS - 1),
  }, now), false);
  assert.equal(stockRequestItemConfirmationIsFresh({ availabilityStatus: "available" }, now), false);
});

test("stale available lines are reopened without losing their saved pricing inputs", () => {
  const now = new Date("2026-11-18T12:00:00.000Z");
  const stale = {
    availabilityStatus: "available",
    confirmedQuantity: 2,
    confirmedAt: new Date(now.getTime() - STOCK_CONFIRMATION_MAX_AGE_MS - 1),
    confirmedBy: "staff-1",
    supplierUnitCost: 200,
    confirmedCustomerPrice: 250,
  };
  const fresh = {
    availabilityStatus: "available",
    confirmedQuantity: 1,
    confirmedAt: now,
  };
  const request = { items: [stale, fresh] };
  assert.deepEqual(staleAvailableStockItems(request.items, now), [stale]);
  assert.deepEqual(resetStaleAvailableItems(request, now), [stale]);
  assert.equal(stale.availabilityStatus, "pending");
  assert.equal(stale.confirmedQuantity, null);
  assert.equal(stale.confirmedAt, null);
  assert.equal(stale.confirmedBy, null);
  assert.equal(stale.supplierUnitCost, 200);
  assert.equal(stale.confirmedCustomerPrice, 250);
  assert.equal(fresh.availabilityStatus, "available");
});

test("background reconciliation never promotes saved available lines into a quote", async () => {
  const changed = await reconcileStockRequest({
    _id: new mongoose.Types.ObjectId(),
    status: "partial",
    items: [{
      quantity: 1,
      confirmedQuantity: 1,
      availabilityStatus: "available",
    }],
  });
  assert.equal(changed, false);
});

test("only active stock-check states can be cancelled by the customer", () => {
  for (const status of ["checking", "partial", "customer_action", "quoted"]) assert.equal(stockRequestCanCancel({ status }), true);
  for (const status of ["expired", "released", "cancelled"]) assert.equal(stockRequestCanCancel({ status }), false);
});

test("item availability and request status distinguish unresolved, unavailable, and customer-action states", () => {
  const available = { quantity: 2, confirmedQuantity: 2, availabilityStatus: "available" };
  const pending = { quantity: 1, confirmedQuantity: null, availabilityStatus: "pending" };
  const unavailable = { quantity: 1, availabilityStatus: "unavailable" };

  assert.equal(stockRequestItemAvailability(available), "available");
  assert.equal(stockRequestItemAvailability({ quantity: 1, confirmedQuantity: 1 }), "available");
  assert.equal(stockRequestItemAvailability(pending), "pending");
  assert.equal(stockRequestItemAvailability(unavailable), "unavailable");
  assert.deepEqual(stockRequestProgress([pending]), { available: 0, unavailable: 0, pending: 1, status: "checking" });
  assert.deepEqual(stockRequestProgress([available, pending]), { available: 1, unavailable: 0, pending: 1, status: "partial" });
  assert.deepEqual(stockRequestProgress([available, unavailable]), { available: 1, unavailable: 1, pending: 0, status: "customer_action" });
  assert.deepEqual(stockRequestProgress([unavailable]), { available: 0, unavailable: 1, pending: 0, status: "customer_action" });
  assert.deepEqual(stockRequestProgress([available]), { available: 1, unavailable: 0, pending: 0, status: "quoted" });
  assert.deepEqual(stockRequestQuoteItems([available, pending, unavailable]), [available]);
  assert.deepEqual(stockRequestQuoteItems([{ quantity: 1, confirmedQuantity: 1 }, unavailable]).length, 1);
});

test("expired quote recheck resets every item decision and clears quote state", () => {
  const now = new Date("2026-11-18T12:00:00.000Z");
  const request = {
    status: "expired",
    customerDecision: "continue",
    verificationTargetAt: new Date("2026-11-17T12:00:00.000Z"),
    quoteExpiresAt: new Date("2026-11-18T11:00:00.000Z"),
    quoteExtendedAt: new Date("2026-11-18T10:00:00.000Z"),
    quoteExtensionCount: 1,
    items: [
      {
        availabilityStatus: "available",
        confirmedQuantity: 2,
        confirmedAt: new Date("2026-11-18T11:00:00.000Z"),
        confirmedBy: "staff-1",
        unavailableReason: "",
        supplier: "supplier-1",
        supplierUnitCost: 200,
        confirmedCustomerPrice: 250,
      },
      {
        availabilityStatus: "unavailable",
        confirmedQuantity: null,
        confirmedAt: new Date("2026-11-18T11:00:00.000Z"),
        confirmedBy: "staff-1",
        unavailableReason: "No stock",
        supplier: "supplier-2",
        supplierUnitCost: 300,
        confirmedCustomerPrice: 350,
      },
    ],
  };
  const update = buildExpiredQuoteRecheckUpdate(request, now);
  assert.equal(request.status, "checking");
  assert.equal(request.customerDecision, null);
  assert.equal(request.quoteExtensionCount, 0);
  assert.equal(request.quoteExpiresAt, null);
  assert.equal(request.quoteExtendedAt, null);
  assert.equal(request.verificationTargetAt.toISOString(), "2026-11-18T14:00:00.000Z");
  for (const item of request.items) {
    assert.equal(item.availabilityStatus, "pending");
    assert.equal(item.confirmedQuantity, null);
    assert.equal(item.confirmedAt, null);
    assert.equal(item.confirmedBy, null);
    assert.equal(item.unavailableReason, "");
  }
  assert.equal(request.items[0].supplier, "supplier-1");
  assert.equal(request.items[0].supplierUnitCost, 200);
  assert.equal(request.items[0].confirmedCustomerPrice, 250);
  assert.equal(update.$set.status, "checking");
  assert.equal(update.$set.quoteRefreshRequestedAt, null);
});

test("expired quote recheck rejects a non-expired request", () => {
  assert.throws(() => buildExpiredQuoteRecheckUpdate({ status: "quoted", items: [] }, new Date()), { statusCode: 409 });
});

test("customer can request one fresh quote for an expired request", () => {
  const now = new Date("2026-11-18T12:00:00.000Z");
  const update = buildExpiredQuoteRefreshRequestUpdate({ status: "expired", quoteRefreshRequestedAt: null }, "customer-1", now);
  assert.equal(update.$set.quoteRefreshRequestedAt, now);
  assert.equal(update.$push.events.type, "customer_quote_refresh_requested");
  assert.equal(update.$push.events.actor, "customer-1");
  assert.throws(() => buildExpiredQuoteRefreshRequestUpdate({ status: "quoted" }, "customer-1", now), { statusCode: 409 });
  assert.throws(() => buildExpiredQuoteRefreshRequestUpdate({
    status: "expired",
    quoteRefreshRequestedAt: now,
  }, "customer-1", now), { statusCode: 409 });
});

test("expired quote recheck leaves the linked placeholder order expired", () => {
  const routeSource = fs.readFileSync(path.join(__dirname, "../routes/stockRequests.js"), "utf8");
  const recheckHandler = routeSource.slice(routeSource.indexOf('router.post("/:id/recheck"'), routeSource.indexOf('router.post("/:id/expire"'));
  const refreshHandler = routeSource.slice(routeSource.indexOf('router.post("/:id/request-refresh"'), routeSource.indexOf('router.post("/:id/recheck"'));
  assert.doesNotMatch(recheckHandler, /\$set:\s*\{\s*status:\s*"pending"\s*\}/);
  assert.match(recheckHandler, /\{ stockRequest: updated\._id, status: "expired" \}/);
  assert.match(refreshHandler, /authorizeStockRequestCustomer\(request, req\)/);
  assert.match(refreshHandler, /quoteRefreshRequestedAt: null/);
});

test("physical hold release requires confirmation and at least one held item", () => {
  const held = {
    status: "expired",
    items: [{ availabilityStatus: "available", quantity: 2, confirmedQuantity: 2 }],
  };
  assert.equal(validateHeldStockRelease(held, true).length, 1);
  assert.throws(() => validateHeldStockRelease(held, false), { statusCode: 400 });
  assert.throws(() => validateHeldStockRelease({
    status: "cancelled",
    items: [{ availabilityStatus: "unavailable", quantity: 1 }],
  }, true), { statusCode: 409 });
});

test("stock request schema accepts customer decision and unavailable-item states", () => {
  const request = new StockRequest({
    status: "customer_action",
    items: [{
      product: new mongoose.Types.ObjectId(),
      name: "Unavailable product",
      quantity: 1,
      catalogPrice: 100,
      availabilityStatus: "unavailable",
      unavailableReason: "Supplier has no stock",
    }],
  });
  assert.equal(request.validateSync(), undefined);
});

test("stock requests belong to the matching account ID or customer email", () => {
  const user = { _id: "user-1", email: "customer@example.com" };
  assert.equal(stockRequestBelongsToUser({ user: "user-1", guestInfo: {} }, user), true);
  assert.equal(stockRequestBelongsToUser({ user: "legacy-user", guestInfo: { email: "CUSTOMER@example.com" } }, user), true);
  assert.equal(stockRequestBelongsToUser({ user: "legacy-user", guestInfo: { email: "other@example.com" } }, user), false);
});

test("stock-request collection routes are registered before the dynamic request-ID route", () => {
  const routes = stockRequestsRouter.stack.filter((layer) => layer.route).map((layer) => layer.route.path);
  assert.ok(routes.indexOf("/admin") >= 0);
  assert.ok(routes.indexOf("/mine") >= 0);
  assert.ok(routes.includes("/:id/unavailable-item"));
  assert.ok(routes.includes("/:id/decision"));
  assert.ok(routes.includes("/:id/request-refresh"));
  assert.ok(routes.includes("/:id/recheck"));
  assert.ok(routes.includes("/:id/release"));
  assert.ok(routes.includes("/:id/reopen-item"));
  assert.ok(routes.indexOf("/admin") < routes.indexOf("/:id"));
  assert.ok(routes.indexOf("/mine") < routes.indexOf("/:id"));
});
