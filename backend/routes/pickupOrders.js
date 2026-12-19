// Pickup zone actions: recording the balance paid at the zone, the customer's
// one-time deadline extension request and Azard's decision, and releasing an
// order whose deadline has passed (paid value goes to Store Balance, never cash).
const express = require("express");
const { customerOrderActionLimiter: actionLimiter } = require("../middleware/rateLimits");
const Order = require("../models/Order");
const User = require("../models/User");
const { protect, requireRole, optionalAuth, requirePermission } = require("../middleware/auth");
const { customerOrderView } = require("../utils/customerOrderView");
const { emitOrderEvent } = require("../utils/orderRealtime");
const { sendOrderUpdateEmail } = require("../utils/email");
const { normalizePhone } = require("../utils/normalizePhone");
const { restoreOrderStockOnce } = require("../utils/orderStock");
const { creditPaidOrderToStoreBalance, customerStoreBalanceMessage } = require("../utils/storeBalance");
const { cancelLinkedStockRequest } = require("../utils/stockRequest");
const { isPickup, balanceDueAtZone, canRequestExtension, extendedCollectBy, pickupState } = require("../utils/pickup");

const router = express.Router();

async function recipientFor(order) {
  if (order.user) return (await User.findById(order.user).select("email"))?.email || "";
  return order.guestInfo?.email || "";
}
const notify = (order, title, message) =>
  recipientFor(order).then((to) => to && sendOrderUpdateEmail(to, order, title, message))
    .catch((err) => console.error("Pickup email failed:", err.message));

// ---- Customer: ask for the 3-day extension (paid-in-full orders only) ----
router.post("/:id/pickup/extension-request", actionLimiter, optionalAuth, async (req, res, next) => {
  try {
    const order = await Order.findOne(req.user ? { _id: req.params.id, user: req.user._id } : { _id: req.params.id, user: null });
    if (!order || !isPickup(order)) return res.status(404).json({ message: "Order not found" });
    if (!req.user) {
      const contact = String(req.body?.contact || "").trim();
      const emailMatches = order.guestInfo?.email && order.guestInfo.email.toLowerCase() === contact.toLowerCase();
      const phoneMatches = order.guestInfo?.phone && normalizePhone(order.guestInfo.phone) === normalizePhone(contact);
      if (!emailMatches && !phoneMatches) return res.status(404).json({ message: "Order not found" });
    }
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (reason.length < 8 || reason.length > 500) return res.status(400).json({ message: "Tell us why you need more time (8 to 500 characters)" });
    if (!canRequestExtension(order)) {
      return res.status(409).json({ message: "An extension isn't available for this order. Only fully paid pickup orders can ask once, before the deadline." });
    }
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, "pickup.extension.status": { $in: ["none", null] }, "pickup.collectedAt": null, "pickup.expiredAt": null },
      {
        $set: { "pickup.extension.status": "requested", "pickup.extension.reason": reason, "pickup.extension.requestedAt": new Date() },
        $push: { events: { type: "pickup_extension_requested", label: "Extra time requested", note: reason } },
      },
      { new: true }
    );
    if (!updated) return res.status(409).json({ message: "The order changed. Refresh and try again." });
    emitOrderEvent(req.app.get("io"), "order-status-updated", updated);
    notify(updated, "Extra time request received", "We received your request for 3 more days. Azard Stores may contact you to ask about the delay, then confirm.");
    res.json(customerOrderView(updated));
  } catch (err) { next(err); }
});

// ---- Admin: approve or decline the extension ----
router.put("/:id/pickup/extension", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    const decision = req.body?.decision;
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 500) : "";
    if (!["approved", "declined"].includes(decision)) return res.status(400).json({ message: "Choose approved or declined" });
    if (decision === "declined" && !note) return res.status(400).json({ message: "Add a short reason when declining" });
    const order = await Order.findById(req.params.id);
    if (!order || !isPickup(order)) return res.status(404).json({ message: "Order not found" });
    if (order.pickup?.extension?.status !== "requested") return res.status(409).json({ message: "There is no extension request waiting" });
    const set = {
      "pickup.extension.status": decision,
      "pickup.extension.decidedAt": new Date(),
      "pickup.extension.decidedBy": req.user._id,
      "pickup.extension.decisionNote": note,
    };
    if (decision === "approved") set["pickup.collectBy"] = extendedCollectBy(order.pickup.collectBy);
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, "pickup.extension.status": "requested", "pickup.collectedAt": null, "pickup.expiredAt": null },
      { $set: set, $push: { events: { type: `pickup_extension_${decision}`, label: decision === "approved" ? "Extra 3 days approved" : "Extra time declined", note, actor: req.user._id } } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ message: "The order changed. Refresh and review again." });
    emitOrderEvent(req.app.get("io"), "order-status-updated", updated);
    notify(updated, decision === "approved" ? "Extra time approved" : "Extra time declined",
      decision === "approved"
        ? `You now have until ${updated.pickup.collectBy.toLocaleDateString("en-KE")} to collect your order.`
        : `We couldn't extend your collection time. ${note}`);
    res.json(updated);
  } catch (err) { next(err); }
});

// ---- Admin: record the balance paid at the pickup zone ----
router.post("/:id/pickup/record-balance", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    const method = req.body?.method;
    if (!["cash", "mpesa"].includes(method)) return res.status(400).json({ message: "Choose cash or M-Pesa" });
    const order = await Order.findById(req.params.id);
    if (!order || !isPickup(order)) return res.status(404).json({ message: "Order not found" });
    if (order.paymentStatus !== "paid" && !order.pickup?.cashAtZone) return res.status(409).json({ message: "The deposit hasn't been confirmed yet" });
    if (!["confirmed", "ready_for_collection"].includes(order.status)) return res.status(409).json({ message: "This order can't take a balance payment now" });
    const due = balanceDueAtZone(order);
    if (due <= 0) return res.status(409).json({ message: "There is no balance left to record on this order" });
    if (Math.abs(Number(req.body?.amount) - due) > 0.009) {
      return res.status(400).json({ message: `Confirm the exact KSh ${due.toLocaleString()} received at the pickup zone` });
    }
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, "pickup.balanceRecordedAt": null, status: order.status, "pickup.expiredAt": null },
      {
        $set: { "pickup.balanceRecordedAt": new Date(), "pickup.balanceMethod": method, "pickup.balanceRecordedBy": req.user._id },
        $push: { events: { type: "pickup_balance_recorded", label: "Balance paid at pickup zone", note: `KSh ${due.toLocaleString()} by ${method === "mpesa" ? "M-Pesa" : "cash"}`, actor: req.user._id } },
      },
      { new: true }
    );
    if (!updated) return res.status(409).json({ message: "The order changed or the balance was already recorded. Refresh and check." });
    emitOrderEvent(req.app.get("io"), "order-status-updated", updated);
    res.json(updated);
  } catch (err) { next(err); }
});

// ---- Admin: release an overdue order back on sale; paid value -> Store Balance ----
router.post("/:id/pickup/release", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order || !isPickup(order)) return res.status(404).json({ message: "Order not found" });
    if (order.paymentStatus !== "paid" || !["confirmed", "ready_for_collection"].includes(order.status)) {
      return res.status(409).json({ message: "Only a paid pickup order that hasn't been collected can be released" });
    }
    if (pickupState(order) !== "overdue") return res.status(409).json({ message: "This order is still within its collection time" });
    if (order.pickup?.extension?.status === "requested") return res.status(409).json({ message: "Decide the customer's extension request first" });
    const claimed = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status, "pickup.expiredAt": null, "pickup.collectedAt": null },
      { $set: { status: "expired", "pickup.expiredAt": new Date(), cancellationReason: "Pickup not collected in time" },
        $push: { events: { type: "pickup_released", label: "Pickup time ended", note: "Items put back on sale", actor: req.user._id } } },
      { new: true }
    );
    if (!claimed) return res.status(409).json({ message: "The order changed. Refresh and try again." });
    await cancelLinkedStockRequest(claimed, "Pickup order was released after its collection time ended.");
    const credit = await creditPaidOrderToStoreBalance(claimed, "Pickup order not collected in time");
    await claimed.save();
    await restoreOrderStockOnce(claimed);
    emitOrderEvent(req.app.get("io"), "order-status-updated", claimed);
    notify(claimed, "Pickup time ended",
      `Your collection time ended, so the items are back on sale. ${customerStoreBalanceMessage(claimed)} You can use it on a new order. Cash refunds are not offered.`);
    res.json({ order: claimed, creditedAmount: credit.amount });
  } catch (err) { next(err); }
});

module.exports = router;
