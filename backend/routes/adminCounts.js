const express = require("express");
const Order = require("../models/Order");
const StockRequest = require("../models/StockRequest");
const { protect, requireRole } = require("../middleware/auth");
const { can } = require("../utils/permissions");
const { adminOrdersVisibilityFilter } = require("../utils/orderVisibility");

const router = express.Router();

// GET /api/admin-counts - the small numbers shown on the admin navigation:
// requests waiting for a stock check, and orders that need someone.
router.get("/", protect, requireRole("admin"), async (req, res, next) => {
  try {
    const [inbox, orders] = await Promise.all([
      can(req.user, "orders") ? StockRequest.countDocuments({ status: { $in: ["checking", "partial"] } }) : 0,
      can(req.user, "orders")
        ? Order.countDocuments({
          $and: [adminOrdersVisibilityFilter(), { $or: [
            { status: "confirmed" },
            { "staffCancelRequest.status": "pending" },
            { returnRequests: { $elemMatch: { status: { $in: ["pending", "approved"] } } } },
            { deliveryIssueRequests: { $elemMatch: { status: { $in: ["open", "investigating"] } } } },
            { cancellationRequests: { $elemMatch: { status: "pending" } } },
            { status: "unavailable", "availabilityIssue.resolutionStatus": "open" },
          ] }],
        })
        : 0,
    ]);
    res.json({ inbox, orders });
  } catch (err) { next(err); }
});

module.exports = router;
