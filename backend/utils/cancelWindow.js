// A paid order can be cancelled online only during the first hour after
// payment. Inside the window the customer sends a cancellation request, which
// pauses the order for staff to review. After it closes, the customer contacts
// Azard Stores. Unpaid orders are not affected by this window.
const CANCEL_WINDOW_MS = 60 * 60 * 1000;
const PAYMENT_EVENT_TYPES = ["payment_received", "payment_test_confirmed"];

// When the order was paid: the latest payment event. Returns null when there
// is none (older orders), which counts as a closed window.
function getPaidAt(order) {
  const events = Array.isArray(order?.events) ? order.events : [];
  let latest = null;
  for (const event of events) {
    if (!PAYMENT_EVENT_TYPES.includes(event?.type) || !event.createdAt) continue;
    const time = new Date(event.createdAt).getTime();
    if (Number.isFinite(time) && (latest === null || time > latest)) latest = time;
  }
  return latest === null ? null : new Date(latest);
}

function cancelWindowInfo(order, now = Date.now(), windowMs = CANCEL_WINDOW_MS) {
  if (order?.paymentStatus !== "paid") return { applies: false, open: true, closesAt: null, msLeft: null };
  const paidAt = getPaidAt(order);
  if (!paidAt) return { applies: true, open: false, closesAt: null, msLeft: 0 };
  const closesAt = new Date(paidAt.getTime() + windowMs);
  const msLeft = Math.max(0, closesAt.getTime() - now);
  return { applies: true, open: msLeft > 0, closesAt, msLeft };
}

module.exports = { CANCEL_WINDOW_MS, getPaidAt, cancelWindowInfo };
