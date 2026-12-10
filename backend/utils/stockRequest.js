const QUOTE_VALIDITY_MS = 12 * 60 * 60 * 1000;
const STOCK_CONFIRMATION_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const StockRequest = require("../models/StockRequest");
const Order = require("../models/Order");
const { emitOrderEvent } = require("./orderRealtime");

function quoteExpiryFrom(now = new Date()) {
  return new Date(now.getTime() + QUOTE_VALIDITY_MS);
}

function validateSetAsideQuantity(requestedQuantity, confirmedQuantity) {
  if (!Number.isInteger(requestedQuantity) || requestedQuantity < 1) {
    const error = new Error("The requested quantity is invalid.");
    error.statusCode = 400;
    throw error;
  }
  if (!Number.isInteger(confirmedQuantity) || confirmedQuantity !== requestedQuantity) {
    const error = new Error(`Set aside exactly the requested quantity of ${requestedQuantity}.`);
    error.statusCode = 400;
    throw error;
  }
  return confirmedQuantity;
}

function canExtendQuote(request, now = new Date()) {
  return request.status === "quoted"
    && request.quoteExtensionCount < 1
    && request.quoteExpiresAt
    && new Date(request.quoteExpiresAt).getTime() > now.getTime();
}

function stockRequestItemConfirmationIsFresh(item, now = new Date()) {
  const confirmedAt = new Date(item?.confirmedAt || 0).getTime();
  const nowTime = new Date(now).getTime();
  return Number.isFinite(confirmedAt)
    && confirmedAt > 0
    && confirmedAt <= nowTime
    && nowTime - confirmedAt <= STOCK_CONFIRMATION_MAX_AGE_MS;
}

function stockRequestItemAvailability(item) {
  if (item?.availabilityStatus === "unavailable") return "unavailable";
  if (item?.availabilityStatus === "available"
    || (item?.confirmedQuantity != null && Number(item.confirmedQuantity) === Number(item.quantity))) {
    return "available";
  }
  return "pending";
}

function staleAvailableStockItems(items = [], now = new Date()) {
  return items.filter((item) =>
    stockRequestItemAvailability(item) === "available"
      && !stockRequestItemConfirmationIsFresh(item, now)
  );
}

function resetStaleAvailableItems(request, now = new Date()) {
  const staleItems = staleAvailableStockItems(request.items, now);
  for (const item of staleItems) {
    item.availabilityStatus = "pending";
    item.confirmedQuantity = null;
    item.confirmedAt = null;
    item.confirmedBy = null;
    item.unavailableReason = "";
  }
  return staleItems;
}

function stockRequestProgress(items = []) {
  const counts = items.reduce((result, item) => {
    result[stockRequestItemAvailability(item)] += 1;
    return result;
  }, { available: 0, unavailable: 0, pending: 0 });
  const status = counts.pending > 0
    ? counts.available > 0 ? "partial" : "checking"
    : counts.unavailable > 0 ? "customer_action" : "quoted";
  return { ...counts, status };
}

function stockRequestQuoteItems(items = []) {
  return items.filter((item) => stockRequestItemAvailability(item) === "available");
}

function stockRequestCanCancel(request) {
  return ["checking", "partial", "customer_action", "quoted"].includes(request.status);
}

function buildExpiredQuoteRecheckUpdate(request, now = new Date()) {
  if (request.status !== "expired") {
    const error = new Error("Only an expired quote can start a stock recheck.");
    error.statusCode = 409;
    throw error;
  }
  for (const item of request.items || []) {
    item.availabilityStatus = "pending";
    item.confirmedQuantity = null;
    item.confirmedAt = null;
    item.confirmedBy = null;
    item.unavailableReason = "";
  }
  request.status = "checking";
  request.customerDecision = null;
  request.verificationTargetAt = new Date(now.getTime() + STOCK_CONFIRMATION_MAX_AGE_MS);
  request.quoteExpiresAt = null;
  request.quoteExtendedAt = null;
  request.quoteExtensionCount = 0;
  return {
    $set: {
      status: "checking",
      customerDecision: null,
      verificationTargetAt: request.verificationTargetAt,
      quoteExpiresAt: null,
      quoteExtendedAt: null,
      quoteExtensionCount: 0,
      quoteRefreshRequestedAt: null,
      items: request.items,
    },
  };
}

function buildExpiredQuoteRefreshRequestUpdate(request, actorId = null, now = new Date()) {
  if (request.status !== "expired") {
    const error = new Error("Only an expired quote can be refreshed.");
    error.statusCode = 409;
    throw error;
  }
  if (request.quoteRefreshRequestedAt) {
    const error = new Error("A fresh quote has already been requested.");
    error.statusCode = 409;
    throw error;
  }
  return {
    $set: { quoteRefreshRequestedAt: now },
    $push: {
      events: {
        type: "customer_quote_refresh_requested",
        label: "Customer requested a fresh quote",
        note: "The customer wants the expired quote rechecked. Confirm current supplier availability and prices before issuing a new quote.",
        actor: actorId,
        createdAt: now,
      },
    },
  };
}

function validateHeldStockRelease(request, confirmed) {
  if (confirmed !== true) {
    const error = new Error("Confirm that the held supplier units were physically returned or released.");
    error.statusCode = 400;
    throw error;
  }
  if (!["expired", "cancelled"].includes(request.status)) {
    const error = new Error("Only expired or cancelled holds can be released.");
    error.statusCode = 409;
    throw error;
  }
  const heldItems = (request.items || []).filter((item) => stockRequestItemAvailability(item) === "available");
  if (!heldItems.length) {
    const error = new Error("There are no held/available items to release.");
    error.statusCode = 409;
    throw error;
  }
  return heldItems;
}

function stockRequestBelongsToUser(request, user) {
  const requestUserId = String(request?.user?._id || request?.user || "");
  const userId = String(user?._id || user?.id || "");
  if (requestUserId && requestUserId === userId) return true;
  const requestEmail = String(request?.guestInfo?.email || "").trim().toLowerCase();
  const userEmail = String(user?.email || "").trim().toLowerCase();
  return Boolean(requestEmail && userEmail && requestEmail === userEmail);
}

async function cancelLinkedStockRequest(order, note) {
  if (!order?.stockRequest) return;
  await StockRequest.updateOne(
    { _id: order.stockRequest, status: { $in: ["checking", "partial", "customer_action", "quoted", "converted"] } },
    {
      $set: { status: "cancelled" },
      $push: { events: { type: "stock_request_cancelled", label: "Stock request cancelled", note, createdAt: new Date() } },
    }
  );
}

async function expireLinkedStockOrder(stockRequest, note, io = null) {
  const order = await Order.findOneAndUpdate(
    { stockRequest: stockRequest._id, status: "pending", checkoutDetailsCompletedAt: null },
    {
      $set: { status: "expired" },
      $push: { events: { type: "order_expired", label: "Quote expired", note, createdAt: new Date() } },
    },
    { new: true }
  );
  if (order) emitOrderEvent(io, "order-status-updated", order);
  return order;
}

async function syncLinkedStockOrder(stockRequest, actorId = null, io = null, {
  quoteIssued = false,
  quoteInvalidated = false,
  availabilityIssue = "",
  confirmedItem = "",
} = {}) {
  const order = await Order.findOne({ stockRequest: stockRequest._id, status: "pending" });
  if (!order) return null;

  const availableItems = stockRequestQuoteItems(stockRequest.items);
  if (quoteIssued) {
    order.items = order.items.filter((line) => availableItems.some((item) =>
      String(line.product) === String(item.product)
        && String(line.variantId || "") === String(item.variantId || "")
    ));
  }
  for (const item of availableItems) {
    const line = order.items.find((candidate) =>
      String(candidate.product) === String(item.product)
        && String(candidate.variantId || "") === String(item.variantId || "")
    );
    if (line) line.price = item.confirmedCustomerPrice;
  }
  for (const item of stockRequest.items) {
    if (stockRequestItemAvailability(item) === "available") continue;
    const line = order.items.find((candidate) =>
      String(candidate.product) === String(item.product)
        && String(candidate.variantId || "") === String(item.variantId || "")
    );
    if (line) line.price = item.catalogPrice;
  }
  order.totalAmount = order.items.reduce((sum, line) => sum + Number(line.price || 0) * line.quantity, 0);
  if (confirmedItem) {
    order.events.push({
      type: "availability_confirmed",
      label: "Item availability confirmed",
      note: confirmedItem,
      actor: actorId,
    });
  }
  if (quoteIssued) {
    order.events.push({
      type: "quote_issued",
      label: "Confirmed quote ready",
      note: "Review delivery and payment details to complete checkout.",
      actor: actorId,
    });
  }
  if (quoteInvalidated) {
    order.events.push({
      type: "quote_invalidated",
      label: "Quote withdrawn for stock recheck",
      note: "An item decision changed. Wait for the updated availability check before continuing.",
      actor: actorId,
    });
  }
  if (availabilityIssue) {
    order.events.push({
      type: "availability_issue",
      label: "Availability update",
      note: availabilityIssue,
      actor: actorId,
    });
  }
  await order.save();
  emitOrderEvent(io, "order-details-updated", order);
  return order;
}

async function reconcileStockRequest(request, io = null) {
  if (!["checking", "partial"].includes(request.status)) return false;
  const progress = stockRequestProgress(request.items);
  if (progress.status === "quoted") return false;
  if (progress.status === request.status) return false;

  const now = new Date();
  const event = progress.status === "customer_action"
      ? {
        type: "customer_decision_needed",
        label: "Customer choice needed",
        note: `${progress.unavailable} item${progress.unavailable === 1 ? "" : "s"} unavailable; the customer can continue with available items or cancel.`,
        createdAt: now,
      }
      : null;
  const update = {
    $set: { status: progress.status },
    ...(event ? { $push: { events: event } } : {}),
  };
  const updated = await StockRequest.findOneAndUpdate(
    { _id: request._id, status: request.status },
    update,
    { new: true }
  );
  if (!updated) return false;

  if (progress.status === "customer_action") {
    const order = await Order.findOne({ stockRequest: updated._id, status: "pending" });
    if (order) {
      order.events.push({
        type: "availability_issue",
        label: "Availability update",
        note: `${progress.unavailable} requested item${progress.unavailable === 1 ? " is" : "s are"} unavailable. Customer choice needed.`,
        createdAt: now,
      });
      await order.save();
      emitOrderEvent(io, "order-details-updated", order);
    }
  } else {
    const order = await Order.findOne({ stockRequest: updated._id, status: "pending" });
    if (order) emitOrderEvent(io, "order-details-updated", order);
  }
  return true;
}

module.exports = {
  QUOTE_VALIDITY_MS,
  STOCK_CONFIRMATION_MAX_AGE_MS,
  quoteExpiryFrom,
  validateSetAsideQuantity,
  canExtendQuote,
  stockRequestItemConfirmationIsFresh,
  staleAvailableStockItems,
  resetStaleAvailableItems,
  stockRequestItemAvailability,
  stockRequestProgress,
  stockRequestQuoteItems,
  stockRequestCanCancel,
  stockRequestBelongsToUser,
  buildExpiredQuoteRecheckUpdate,
  buildExpiredQuoteRefreshRequestUpdate,
  validateHeldStockRelease,
  cancelLinkedStockRequest,
  expireLinkedStockOrder,
  syncLinkedStockOrder,
  reconcileStockRequest,
};
