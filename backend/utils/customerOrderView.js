const PRIVATE_ORDER_FIELDS = [
  "adminCorrections",
  "paymentReminders",
  "paymentInitiationAt",
  "paymentTestStatus",
  "refundReference",
  "paystackReference",
  "paystackStatusQueriedAt",
  "mpesaCheckoutRequestId",
  "mpesaStatusQueriedAt",
  "stockReservationTracked",
  "stockReservationCommittedAt",
  "stockNeedsReservation",
  "stockRestoredAt",
  "availabilityConfirmationInProgress",
];

function withoutKeys(value, keys) {
  if (!value || typeof value !== "object") return value;
  for (const key of keys) delete value[key];
  return value;
}

const { cancelWindowInfo } = require("./cancelWindow");
const { amountDueOnline, balanceDueAtZone, pickupState, canRequestExtension, isPickup } = require("./pickup");

function customerOrderView(order) {
  if (!order) return order;
  const view = typeof order.toObject === "function" ? order.toObject() : JSON.parse(JSON.stringify(order));
  withoutKeys(view, PRIVATE_ORDER_FIELDS);

  // Pickup zone orders: what to pay online now, what is left for the zone, and
  // where the order stands against its collection deadline.
  if (isPickup(order)) {
    view.pickupSummary = {
      payOnlineNow: order.paymentStatus === "paid" ? 0 : amountDueOnline(order),
      payAtZone: balanceDueAtZone(order),
      state: pickupState(order),
      canRequestExtension: canRequestExtension(order),
    };
  }

  // Lets the order screen show the "cancel within 1 hour" countdown.
  const cancelWindow = cancelWindowInfo(order);
  view.cancelWindow = cancelWindow.applies
    ? { open: cancelWindow.open, closesAt: cancelWindow.closesAt }
    : null;

  if (Array.isArray(view.paymentAttempts)) {
    view.paymentAttempts = view.paymentAttempts.map((attempt) => withoutKeys(attempt, ["phone"]));
  }
  if (Array.isArray(view.additionalPaymentRefunds)) {
    view.additionalPaymentRefunds = view.additionalPaymentRefunds.map((refund) => withoutKeys(refund, ["reference", "refundReference"]));
  }
  if (Array.isArray(view.additionalPaymentCredits)) {
    view.additionalPaymentCredits = view.additionalPaymentCredits.map((credit) => withoutKeys(credit, ["reference"]));
  }
  if (Array.isArray(view.events)) {
    view.events = view.events.map((event) => {
      withoutKeys(event, ["actor"]);
      if (["customer_details_corrected", "delivery_destination_corrected", "additional_payment_refunded", "late_payment_after_expiry"].includes(event.type)) {
        event.note = "";
      }
      return event;
    });
  }

  for (const item of view.items || []) withoutKeys(item, ["loadedBy"]);
  withoutKeys(view.deliveryCorrection, ["reason", "actor"]);
  withoutKeys(view.deliveryConfirmation, ["confirmedBy"]);
  withoutKeys(view.availabilityIssue, ["resolvedBy"]);
  for (const request of view.cancellationRequests || []) withoutKeys(request, ["decidedBy"]);
  for (const issue of view.deliveryIssueRequests || []) withoutKeys(issue, ["resolvedBy"]);
  return view;
}

module.exports = { customerOrderView };
