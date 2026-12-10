function orderNeedsAttention(order) {
  const paymentActionRequired = ["mpesa", "paystack"].includes(order.paymentMethod)
    && order.status === "confirmed"
    && order.paymentStatus !== "paid";

  return order.status === "unavailable"
    || order.paymentStatus === "failed"
    || paymentActionRequired
    || order.paymentAttempts?.some((attempt) => attempt.status === "review")
    || order.paymentAttempts?.some((attempt) => attempt.provider === "paystack" && attempt.status === "pending")
    || order.cancellationRequests?.some((request) => request.status === "pending")
    || order.deliveryIssueRequests?.some((issue) => ["open", "investigating"].includes(issue.status))
    || order.returnRequests?.some((request) => ["pending", "approved"].includes(request.status) || (request.status === "completed" && !request.storeBalanceIssuedAt))
    || order.additionalPaymentRefunds?.some((payment) => payment.status === "refund_pending")
    || order.storeBalanceClaimStatus === "pending";
}

const COMPLETED_ORDER_STATUSES = new Set(["collected", "delivered", "cancelled", "expired", "unavailable"]);
const REQUEST_CATEGORIES = {
  customer_action: "attention",
  quoted: "attention",
  checking: "in_progress",
  partial: "in_progress",
  expired: "completed",
  released: "completed",
  cancelled: "completed",
  converted: "completed",
};

function customerOrderCategory(entry) {
  if (entry.type === "request") {
    return REQUEST_CATEGORIES[entry.request.status] || "in_progress";
  }

  const order = entry.order;
  if (orderNeedsAttention(order)) return "attention";
  return COMPLETED_ORDER_STATUSES.has(order.status) ? "completed" : "in_progress";
}

function getStockRequestId(order) {
  const stockRequest = order.stockRequest;
  return stockRequest && typeof stockRequest === "object"
    ? String(stockRequest._id || "")
    : String(stockRequest || "");
}

function mergeCustomerOrderEntries(orders, requests) {
  const orderEntries = orders
    .filter((order) => !getStockRequestId(order) || order.checkoutDetailsCompletedAt)
    .map((order) => ({
      type: "order",
      id: `order:${order._id}`,
      order,
      createdAt: order.createdAt,
    }));
  const representedRequestIds = new Set(orders
    .filter((order) => order.checkoutDetailsCompletedAt)
    .map(getStockRequestId)
    .filter(Boolean));
  const requestEntries = requests
    .filter((request) => !representedRequestIds.has(String(request._id)))
    .map((request) => ({
      type: "request",
      id: `request:${request._id}`,
      request,
      createdAt: request.createdAt,
    }));

  return [...orderEntries, ...requestEntries]
    .map((entry) => ({ ...entry, category: customerOrderCategory(entry) }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export { customerOrderCategory, mergeCustomerOrderEntries, orderNeedsAttention };
