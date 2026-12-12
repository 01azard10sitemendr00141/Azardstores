const express = require("express");
const Order = require("../models/Order");
const StockRequest = require("../models/StockRequest");
const User = require("../models/User");
const { protect } = require("../middleware/auth");
const { buildNotifications } = require("../utils/customerNotifications");

const router = express.Router();
const since = () => new Date(Date.now() - 31 * 24 * 60 * 60 * 1000);

// GET /api/my-notifications - the signed-in customer's bell.
router.get("/", protect, async (req, res, next) => {
  try {
    const [orders, requests, me] = await Promise.all([
      Order.find({ user: req.user._id, updatedAt: { $gte: since() } }).select("events").lean(),
      StockRequest.find({ user: req.user._id, updatedAt: { $gte: since() } }).select("events").lean(),
      User.findById(req.user._id).select("notificationsSeenAt").lean(),
    ]);
    res.json(buildNotifications({ orders, requests, seenAt: me?.notificationsSeenAt }));
  } catch (err) { next(err); }
});

// POST /api/my-notifications/seen - mark everything up to now as read.
router.post("/seen", protect, async (req, res, next) => {
  try {
    await User.updateOne({ _id: req.user._id }, { $set: { notificationsSeenAt: new Date() } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
