// The customer's bell: a newest-first list built from the events already
// recorded on their orders and stock requests, so nothing new has to be
// written when things happen. Only events a customer cares about are shown.
const ORDER_EVENTS = {
  payment_received: ["Payment received", "We've got your payment."],
  payment_failed: ["Payment didn't go through", "Open the order to try again. Your items are still held."],
  payment_not_confirmed: ["Payment not confirmed yet", "We couldn't confirm your payment yet."],
  status_confirmed: ["Order confirmed", "We're preparing your order."],
  status_shipped: ["Your order has been sent", "Open the order to see who is delivering it."],
  status_ready_for_collection: ["Ready for collection", "Your order is ready to collect."],
  status_delivered: ["Delivered", "Your order was delivered."],
  status_collected: ["Collected", "Thanks for collecting your order."],
  status_cancelled: ["Order cancelled", "Your order was cancelled."],
  store_balance_issued: ["Store Balance added", "Money was added to your Store Balance."],
  pickup_balance_recorded: ["Balance received", "We recorded your payment at the pickup zone."],
  pickup_extension_approved: ["Extra 3 days approved", "You have more time to collect your order."],
  pickup_extension_declined: ["Extra time not approved", "Open the order for details."],
  pickup_released: ["Pickup time ended", "Your items went back on sale. What you paid is in your Store Balance."],
  delivery_issue_reported: ["Delivery problem received", "We're looking into it."],
  delivery_issue_investigating: ["Update on your delivery problem", "We've sent you an update. Open the order to read it."],
  delivery_issue_resolved: ["Delivery problem resolved", "Open the order to see what we did."],
  cancellation_request_approved: ["Cancellation approved", "Your order was cancelled. Any payment is in your Store Balance."],
  cancellation_request_rejected: ["Cancellation not approved", "Open the order for details."],
  return_approved: ["Return approved", "Open the order for how to hand the item back."],
  return_rejected: ["Return not approved", "Open the order for the reason."],
  return_completed: ["Return completed", "We checked your item. Open the order for the Store Balance added."],
  exchange_approved: ["Exchange approved", "Open the order for how to hand the item back."],
  exchange_rejected: ["Exchange not approved", "Open the order for the reason."],
  exchange_completed: ["Exchange completed", "We checked your item. Open the order for details."],
  availability_issue_resolved: ["Item not available: sorted", "Open the order to see the replacement or Store Balance."],
};
const REQUEST_EVENTS = {
  quote_issued: ["Stock check done", "Your quote is ready. Review it and pay within 12 hours."],
  quote_extended: ["Quote extended", "You have more time to pay."],
  quote_expired: ["Quote expired", "Ask for a fresh quote when you're ready."],
};

const WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ITEMS = 40;

function collect(documents, table, kind, now) {
  const items = [];
  for (const doc of documents || []) {
    for (const event of doc.events || []) {
      const entry = table[event?.type];
      const time = new Date(event?.createdAt).getTime();
      if (!entry || !Number.isFinite(time) || now - time > WINDOW_MS || time > now + 60_000) continue;
      items.push({
        id: `${kind}:${doc._id}:${event.type}:${time}`,
        kind, targetId: String(doc._id), type: event.type,
        title: entry[0], message: entry[1], createdAt: new Date(time),
      });
    }
  }
  return items;
}

function buildNotifications({ orders, requests, seenAt, now = Date.now() }) {
  const seen = seenAt ? new Date(seenAt).getTime() : 0;
  const items = [...collect(orders, ORDER_EVENTS, "order", now), ...collect(requests, REQUEST_EVENTS, "stock-request", now)]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_ITEMS)
    .map((item) => ({ ...item, unread: item.createdAt.getTime() > seen }));
  return { items, unreadCount: items.filter((item) => item.unread).length };
}

module.exports = { buildNotifications, ORDER_EVENTS, REQUEST_EVENTS };
