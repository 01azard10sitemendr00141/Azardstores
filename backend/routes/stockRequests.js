const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");
const StockRequest = require("../models/StockRequest");
const Order = require("../models/Order");
const Product = require("../models/Product");
const Supplier = require("../models/Supplier");
const User = require("../models/User");
const { protect, requireRole, optionalAuth, setAuthCookie, signAuthToken, requirePermission } = require("../middleware/auth");
const { parseListQuery, escapeRegex, queryText } = require("../utils/listQuery");
const { normalizePhone } = require("../utils/normalizePhone");
const { quoteExpiryFrom, validateSetAsideQuantity, canExtendQuote, stockRequestItemAvailability, stockRequestProgress, stockRequestItemConfirmationIsFresh, staleAvailableStockItems, resetStaleAvailableItems, stockRequestCanCancel, stockRequestBelongsToUser, expireLinkedStockOrder, syncLinkedStockOrder, buildExpiredQuoteRecheckUpdate, buildExpiredQuoteRefreshRequestUpdate, validateHeldStockRelease } = require("../utils/stockRequest");
const { emitOrderCreatedEvent, emitOrderEvent } = require("../utils/orderRealtime");

const router = express.Router();
const QUOTE_HOURS = 12;

function isQuotedAndActive(request, now = new Date()) {
  return request.status === "quoted" && request.quoteExpiresAt && request.quoteExpiresAt > now;
}

function authorizeStockRequestCustomer(request, req) {
  if (req.user) return stockRequestBelongsToUser(request, req.user);
  const contact = normalizePhone(String(req.body?.contact || ""));
  const email = String(req.body?.contact || "").trim().toLowerCase();
  return normalizePhone(request.guestInfo.phone) === contact
    || String(request.guestInfo.email || "").trim().toLowerCase() === email;
}

router.get("/admin", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    const { page, limit, search } = parseListQuery(req.query);
    const filter = {};
    const status = String(req.query.status || "");
    if (["checking", "partial", "customer_action", "quoted", "expired", "released", "cancelled", "converted"].includes(status)) filter.status = status;
    if (search) {
      const literal = new RegExp(escapeRegex(queryText(search)), "i");
      filter.$or = [{ "guestInfo.name": literal }, { "guestInfo.phone": literal }, { "guestInfo.email": literal }, { "items.name": literal }];
    }
    const [requests, total] = await Promise.all([
      StockRequest.find(filter).populate("items.supplier", "name contact").populate("items.confirmedBy", "name").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
      StockRequest.countDocuments(filter),
    ]);
    res.json({ requests, total, page, pages: Math.ceil(total / limit) });
  } catch (error) { next(error); }
});

router.get("/mine", protect, async (req, res, next) => {
  try {
    const email = String(req.user.email || "").trim();
    const requests = await StockRequest.find({
      status: { $ne: "converted" },
      $or: [
        { user: req.user._id },
        ...(email ? [{ "guestInfo.email": new RegExp(`^${escapeRegex(email)}$`, "i") }] : []),
      ],
    })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({
      requests: requests.map((request) => ({
        _id: request._id,
        status: request.status,
        customerDecision: request.customerDecision,
        createdAt: request.createdAt,
        verificationTargetAt: request.verificationTargetAt,
        quoteExpiresAt: request.quoteExpiresAt,
        items: request.items.map((item) => ({
          _id: item._id,
          name: item.name,
          variantName: item.variantName,
          quantity: item.quantity,
          confirmedQuantity: item.confirmedQuantity,
          confirmedCustomerPrice: item.confirmedCustomerPrice,
          confirmedAt: item.confirmedAt,
          availabilityStatus: stockRequestItemAvailability(item),
          unavailableReason: item.unavailableReason,
        })),
      })),
    });
  } catch (error) { next(error); }
});

router.get("/:id", optionalAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: "Stock request not found." });
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (req.user) {
      if (!stockRequestBelongsToUser(request, req.user)) return res.status(404).json({ message: "Stock request not found." });
    } else {
      const contact = normalizePhone(String(req.query.contact || ""));
      const email = String(req.query.contact || "").trim().toLowerCase();
      const phoneMatches = normalizePhone(request.guestInfo.phone) === contact;
      const emailMatches = String(request.guestInfo.email || "").trim().toLowerCase() === email;
      if (!phoneMatches && !emailMatches) return res.status(404).json({ message: "Stock request not found." });
    }
    const view = request.toObject();
    view.items = view.items.map((item) => ({
      _id: item._id,
      product: item.product,
      variantId: item.variantId,
      name: item.name,
      variantName: item.variantName,
      quantity: item.quantity,
      catalogPrice: item.catalogPrice,
      confirmedQuantity: item.confirmedQuantity,
      confirmedCustomerPrice: item.confirmedCustomerPrice,
      availabilityStatus: stockRequestItemAvailability(item),
      unavailableReason: item.unavailableReason,
      transferTimeHours: item.transferTimeHours,
      confirmedAt: item.confirmedAt,
    }));
    for (const event of view.events || []) {
      delete event.actor;
    }
    res.json(view);
  } catch (error) { next(error); }
});

router.post("/", optionalAuth, async (req, res, next) => {
  try {
    const body = req.body || {};
    let orderUser = req.user || null;
    let createdUser = null;
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) {
      return res.status(400).json({ message: "Select one to 100 cart items." });
    }
    if (req.user) {
      if (req.user.accountSetupStage !== "complete") {
        return res.status(403).json({ message: "Complete your account setup before submitting another order." });
      }
      if (!req.user.phone) return res.status(400).json({ message: "Add a phone number to your account before requesting stock confirmation." });
    } else {
      const guest = body.guestInfo || {};
      const email = String(guest.email || "").trim().toLowerCase();
      if (!String(guest.name || "").trim() || !String(guest.phone || "").trim() || !email) {
        return res.status(400).json({ message: "Name, phone, and email are required to create your order and account." });
      }
      if (String(guest.name).trim().length > 100 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ message: "Enter a valid name and email address." });
      }
      const phone = normalizePhone(guest.phone);
      if (!/^254[17]\d{8}$/.test(phone)) {
        return res.status(400).json({ message: "Enter a valid Kenyan mobile number." });
      }
      const existingUser = await User.findOne({ email }).select("_id");
      if (existingUser) {
        return res.status(409).json({
          code: "ACCOUNT_EXISTS",
          message: "An account already uses this email. Sign in, then submit your cart to add this order to your account.",
        });
      }
    }

    const productIds = [...new Set(body.items.map((item) => String(item.productId || "")))];
    if (productIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ message: "A stock-request product ID is invalid." });
    }
    const products = await Product.find({ _id: { $in: productIds } }).select("name images shop variants._id variants.name variants.price variants.image price");
    const productsById = new Map(products.map((product) => [String(product._id), product]));
    const items = [];
    for (const entry of body.items) {
      const product = productsById.get(String(entry.productId));
      if (!product) return res.status(400).json({ message: "A selected product no longer exists." });
      const quantity = Number(entry.quantity);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return res.status(400).json({ message: "Item quantities must be whole numbers from 1 to 99." });
      let variant = null;
      if (entry.variantId) {
        if (!mongoose.Types.ObjectId.isValid(String(entry.variantId))) return res.status(400).json({ message: "A stock-request option ID is invalid." });
        variant = product.variants.find((option) => String(option._id) === String(entry.variantId));
        if (!variant) return res.status(400).json({ message: `The selected option for "${product.name}" no longer exists.` });
      }
      items.push({
        product: product._id,
        variantId: variant?._id || null,
        name: product.name,
        variantName: variant?.name || "",
        quantity,
        catalogPrice: Number(variant?.price ?? product.price ?? 0),
      });
    }

    const now = new Date();
    let request = null;
    let order = null;
    try {
      if (!orderUser) {
        createdUser = await User.create({
          name: String(body.guestInfo.name).trim(),
          email: String(body.guestInfo.email).trim().toLowerCase(),
          phone: normalizePhone(body.guestInfo.phone),
          password: crypto.randomBytes(32).toString("hex"),
          accountSetupStage: "password_required",
        });
        orderUser = createdUser;
      }
      request = await StockRequest.create({
        user: orderUser._id,
        guestInfo: {
          name: orderUser.name,
          phone: orderUser.phone,
          email: orderUser.email,
        },
        items,
        verificationTargetAt: new Date(now.getTime() + 2 * 60 * 60 * 1000),
        events: [{ type: "stock_check_requested", label: "Stock check requested", createdAt: now }],
      });
      const orderItems = items.map((item) => {
        const product = productsById.get(String(item.product));
        const variant = item.variantId ? product.variants.id(item.variantId) : null;
        return {
          product: item.product,
          name: item.name,
          variantId: item.variantId,
          variantName: item.variantName,
          price: item.catalogPrice,
          quantity: item.quantity,
          image: variant?.image || product.images?.[0] || "",
        };
      });
      order = await Order.create({
        _id: request._id,
        user: orderUser._id,
        stockRequest: request._id,
        billingSnapshot: { name: orderUser.name, email: orderUser.email, phone: orderUser.phone },
        items: orderItems,
        totalAmount: items.reduce((sum, item) => sum + item.catalogPrice * item.quantity, 0),
        deliveryFee: 0,
        deliveryAddress: "",
        deliveryCounty: "",
        deliveryTown: "",
        paymentMethod: "pending",
        paymentStatus: "unpaid",
        status: "pending",
        stockNeedsReservation: false,
        loadingCheckpointRequired: true,
        checkoutDetailsCompletedAt: null,
        invoiceNumber: "",
        invoiceIssuedAt: null,
        events: [{
          type: "order_placed",
          label: "Order received",
          note: "Staff are checking item availability and prices. No payment is due and no stock is reserved yet.",
          createdAt: now,
        }],
      });
    } catch (error) {
      if (order) await Order.deleteOne({ _id: order._id });
      if (request) await StockRequest.deleteOne({ _id: request._id });
      if (createdUser) await User.deleteOne({ _id: createdUser._id });
      if (error.code === 11000) {
        return res.status(409).json({
          code: "ACCOUNT_EXISTS",
          message: "An account already uses this email. Sign in, then submit your cart to add this order to your account.",
        });
      }
      throw error;
    }

    if (createdUser) setAuthCookie(res, signAuthToken(createdUser));
    emitOrderCreatedEvent(req.app.get("io"), order);
    res.status(201).json({
      ...request.toObject(),
      orderId: order._id,
      accountCreated: Boolean(createdUser),
      // Cross-site browsers (previews, some phones) don't send the cookie, so hand back the session token too.
      token: createdUser ? signAuthToken(createdUser) : undefined,
      user: createdUser ? {
        id: createdUser._id,
        name: createdUser.name,
        email: createdUser.email,
        phone: createdUser.phone,
        role: createdUser.role,
        accountSetupStage: createdUser.accountSetupStage,
        isEmailVerified: createdUser.isEmailVerified,
        isPhoneVerified: createdUser.isPhoneVerified,
      } : undefined,
    });
  } catch (error) { next(error); }
});

router.post("/:id/cancel", optionalAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: "Stock request not found." });
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (!authorizeStockRequestCustomer(request, req)) return res.status(404).json({ message: "Stock request not found." });
    if (!stockRequestCanCancel(request)) return res.status(409).json({ message: "This stock request can no longer be cancelled from the customer page." });
    request.status = "cancelled";
    request.events.push({ type: "stock_request_cancelled", label: "Stock request cancelled", createdAt: new Date() });
    await request.save();
    const order = await Order.findOne({ stockRequest: request._id, status: "pending" });
    if (order && !order.checkoutDetailsCompletedAt) {
      order.status = "cancelled";
      order.cancellationReason = "Customer cancelled the stock check.";
      order.events.push({ type: "status_cancelled", label: "Order cancelled", note: order.cancellationReason });
      await order.save();
      emitOrderEvent(req.app.get("io"), "order-status-updated", order);
    }
    res.json(request);
  } catch (error) { next(error); }
});

router.post("/:id/confirm-item", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid stock request ID." });
    const itemId = String(req.body?.itemId || "");
    const supplierId = String(req.body?.supplierId || "");
    if (!mongoose.Types.ObjectId.isValid(supplierId)) return res.status(400).json({ message: "Choose a valid supplier." });
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (!["checking", "partial"].includes(request.status)) return res.status(409).json({ message: "This stock request cannot accept another item confirmation." });
    const item = request.items.id(itemId);
    if (!item) return res.status(404).json({ message: "Stock request item not found." });
    const progressBeforeConfirmation = stockRequestProgress(request.items);
    const itemAvailability = stockRequestItemAvailability(item);
    const correctingStaleConfirmation = itemAvailability === "available"
      && !stockRequestItemConfirmationIsFresh(item);
    const recoveringUnissuedQuote = itemAvailability === "available"
      && progressBeforeConfirmation.status === "quoted"
      && ["checking", "partial"].includes(request.status);
    if (itemAvailability !== "pending" && !correctingStaleConfirmation && !recoveringUnissuedQuote) {
      return res.status(409).json({ message: "This item already has a current availability decision." });
    }
    const supplier = await Supplier.findOne({ _id: supplierId, isActive: true });
    if (!supplier) return res.status(400).json({ message: "Choose an active supplier." });

    const confirmedQuantity = Number(req.body.confirmedQuantity);
    const supplierUnitCost = Number(req.body.supplierUnitCost);
    const confirmedCustomerPrice = Number(req.body.confirmedCustomerPrice);
    const transferTimeHours = Number(req.body.transferTimeHours);
    validateSetAsideQuantity(item.quantity, confirmedQuantity);
    if (!Number.isFinite(supplierUnitCost) || supplierUnitCost < 0) return res.status(400).json({ message: "Enter a valid supplier unit cost." });
    if (!Number.isFinite(confirmedCustomerPrice) || confirmedCustomerPrice < 0) return res.status(400).json({ message: "Enter a valid customer price." });
    if (!Number.isFinite(transferTimeHours) || transferTimeHours < 1) return res.status(400).json({ message: "Enter a valid supplier transfer time." });

    if (recoveringUnissuedQuote) {
      for (const otherItem of request.items) {
        if (String(otherItem._id) === String(item._id)) continue;
        if (stockRequestItemAvailability(otherItem) !== "available") continue;
        otherItem.availabilityStatus = "pending";
        otherItem.confirmedQuantity = null;
        otherItem.confirmedAt = null;
        otherItem.confirmedBy = null;
      }
    }
    item.supplier = supplier._id;
    item.confirmedQuantity = confirmedQuantity;
    item.availabilityStatus = "available";
    item.unavailableReason = "";
    item.supplierUnitCost = supplierUnitCost;
    item.confirmedCustomerPrice = confirmedCustomerPrice;
    item.transferTimeHours = transferTimeHours;
    const now = new Date();
    item.confirmedAt = now;
    item.confirmedBy = req.user._id;
    request.events.push({ type: "stock_item_confirmed", label: "Item set aside", note: item.name, actor: req.user._id });
    const staleItems = resetStaleAvailableItems(request, now);
    const progress = stockRequestProgress(request.items);
    const quoteIssued = progress.status === "quoted"
      || (progress.status === "customer_action" && progress.available > 0 && request.customerDecision === "continue");
    request.status = quoteIssued ? "quoted" : progress.status;
    if (quoteIssued) {
      request.quoteExpiresAt = quoteExpiryFrom(now);
      request.events.push({
        type: "quote_issued",
        label: "Confirmed quote issued",
        note: request.customerDecision === "continue"
          ? `Customer continued after the fresh stock check. Valid for ${QUOTE_HOURS} hours.`
          : `Valid for ${QUOTE_HOURS} hours.`,
        actor: req.user._id,
      });
    } else if (progress.status === "customer_action") {
      if (progress.available === 0) request.customerDecision = null;
      request.events.push({
        type: "customer_decision_needed",
        label: "Customer choice needed",
        note: `${progress.unavailable} item${progress.unavailable === 1 ? "" : "s"} unavailable; the customer can continue with available items or cancel.`,
        actor: req.user._id,
      });
    } else if (staleItems.length) {
      request.events.push({
        type: "stock_recheck_required",
        label: "Fresh stock confirmation required",
        note: `${staleItems.map((staleItem) => staleItem.name).join(", ")} need a new availability check before a quote can start.`,
        actor: req.user._id,
      });
    }
    await request.save();
    await syncLinkedStockOrder(request, req.user._id, req.app.get("io"), { quoteIssued, confirmedItem: item.name });
    res.json(request);
  } catch (error) { next(error); }
});

router.post("/:id/unavailable-item", protect, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid stock request ID." });
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (!["checking", "partial"].includes(request.status)) return res.status(409).json({ message: "This stock request cannot accept another item decision." });
    const item = request.items.id(String(req.body?.itemId || ""));
    if (!item) return res.status(404).json({ message: "Stock request item not found." });
    const progressBeforeDecision = stockRequestProgress(request.items);
    const itemAvailability = stockRequestItemAvailability(item);
    const correctingStaleConfirmation = itemAvailability === "available"
      && !stockRequestItemConfirmationIsFresh(item);
    const recoveringUnissuedQuote = itemAvailability === "available"
      && progressBeforeDecision.status === "quoted"
      && ["checking", "partial"].includes(request.status);
    if (itemAvailability !== "pending" && !correctingStaleConfirmation && !recoveringUnissuedQuote) {
      return res.status(409).json({ message: "This item already has a current availability decision." });
    }
    if (recoveringUnissuedQuote) {
      for (const otherItem of request.items) {
        if (String(otherItem._id) === String(item._id)) continue;
        if (stockRequestItemAvailability(otherItem) !== "available") continue;
        otherItem.availabilityStatus = "pending";
        otherItem.confirmedQuantity = null;
        otherItem.confirmedAt = null;
        otherItem.confirmedBy = null;
      }
    }

    const reason = String(req.body?.reason || "").trim().slice(0, 500);
    item.availabilityStatus = "unavailable";
    item.unavailableReason = reason;
    item.confirmedAt = new Date();
    item.confirmedBy = req.user._id;
    request.events.push({
      type: "stock_item_unavailable",
      label: "Item unavailable",
      note: reason ? `${item.name}: ${reason}` : item.name,
      actor: req.user._id,
    });
    const staleItems = resetStaleAvailableItems(request, new Date());
    const progress = stockRequestProgress(request.items);
    request.status = progress.status;
    if (progress.status === "customer_action") {
      request.events.push({
        type: "customer_decision_needed",
        label: "Customer choice needed",
        note: `${progress.unavailable} item${progress.unavailable === 1 ? "" : "s"} unavailable; the customer can continue with available items or cancel.`,
        actor: req.user._id,
      });
    } else if (staleItems.length) {
      request.events.push({
        type: "stock_recheck_required",
        label: "Fresh stock confirmation required",
        note: `${staleItems.map((staleItem) => staleItem.name).join(", ")} need a new availability check before a quote can start.`,
        actor: req.user._id,
      });
    }
    await request.save();
    await syncLinkedStockOrder(request, req.user._id, req.app.get("io"), {
      availabilityIssue: reason ? `${item.name} is unavailable: ${reason}` : `${item.name} is unavailable.`,
    });
    res.json(request);
  } catch (error) { next(error); }
});

router.post("/:id/decision", optionalAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: "Stock request not found." });
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (!authorizeStockRequestCustomer(request, req)) return res.status(404).json({ message: "Stock request not found." });
    if (request.status !== "customer_action") return res.status(409).json({ message: "This stock request is not waiting for a customer decision." });

    const decision = String(req.body?.decision || "");
    const progressBeforeDecision = stockRequestProgress(request.items);
    if (progressBeforeDecision.pending > 0) return res.status(409).json({ message: "Wait until every requested item has an availability update." });
    const now = new Date();
    const staleItems = decision === "continue" ? resetStaleAvailableItems(request, now) : [];
    const progress = stockRequestProgress(request.items);
    if (decision === "continue") {
      if (progress.available === 0) return res.status(409).json({ message: "No items are available to continue with. Cancel this request instead." });
      request.customerDecision = "continue";
      if (staleItems.length) {
        request.status = "partial";
        request.quoteExpiresAt = null;
        request.events.push({
          type: "stock_recheck_required",
          label: "Fresh stock confirmation required",
          note: `${staleItems.map((item) => item.name).join(", ")} need a new availability check before the quote can start.`,
        });
      } else {
        request.status = "quoted";
        request.quoteExpiresAt = quoteExpiryFrom(now);
        request.events.push({
          type: "customer_continued_available_items",
          label: "Customer continued with available items",
          note: `Quote issued for ${progress.available} available item${progress.available === 1 ? "" : "s"}.`,
        });
        request.events.push({
          type: "quote_issued",
          label: "Confirmed quote issued",
          note: `Valid for ${QUOTE_HOURS} hours.`,
        });
      }
      await request.save();
      await syncLinkedStockOrder(request, req.user?._id, req.app.get("io"), { quoteIssued: !staleItems.length });
    } else if (decision === "cancel") {
      request.status = "cancelled";
      request.customerDecision = "cancel";
      request.events.push({ type: "stock_request_cancelled", label: "Request cancelled by customer" });
      await request.save();
      const order = await Order.findOne({ stockRequest: request._id, status: "pending", checkoutDetailsCompletedAt: null });
      if (order) {
        order.status = "cancelled";
        order.cancellationReason = "Customer cancelled after reviewing the item availability.";
        order.events.push({ type: "status_cancelled", label: "Order cancelled", note: order.cancellationReason });
        await order.save();
        emitOrderEvent(req.app.get("io"), "order-status-updated", order);
      }
    } else {
      return res.status(400).json({ message: "Choose whether to continue with available items or cancel the request." });
    }
    res.json(request);
  } catch (error) { next(error); }
});

router.post("/:id/issue-quote", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (!["checking", "partial"].includes(request.status)) return res.status(409).json({ message: "This stock request cannot issue a quote." });
    const incomplete = request.items.find((item) => stockRequestItemAvailability(item) !== "available" || item.confirmedQuantity == null || item.confirmedQuantity < item.quantity);
    if (incomplete) return res.status(409).json({ message: `Set aside stock for "${incomplete.name}" before issuing the quote.` });
    const now = new Date();
    const staleItems = staleAvailableStockItems(request.items, now);
    if (staleItems.length) {
      return res.status(409).json({ message: `Reconfirm availability for ${staleItems.map((item) => item.name).join(", ")} before issuing the quote.` });
    }
    request.status = "quoted";
    request.quoteExpiresAt = quoteExpiryFrom(now);
    request.events.push({ type: "quote_issued", label: "Confirmed quote issued", note: `Valid for ${QUOTE_HOURS} hours.`, actor: req.user._id });
    await request.save();
    await syncLinkedStockOrder(request, req.user._id, req.app.get("io"), { quoteIssued: true });
    res.json(request);
  } catch (error) { next(error); }
});

router.post("/:id/extend", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (!canExtendQuote(request, new Date())) return res.status(409).json({ message: "Only an active quote with no prior extension can be extended." });
    const now = new Date();
    const staleItems = resetStaleAvailableItems(request, now);
    if (staleItems.length) {
      request.status = "partial";
      request.quoteExpiresAt = null;
      request.quoteExtendedAt = now;
      request.quoteExtensionCount = 1;
      request.events.push({
        type: "quote_recheck_requested",
        label: "Quote paused for stock recheck",
        note: `${staleItems.map((item) => item.name).join(", ")} need a fresh availability check. A new 12-hour quote starts after all required checks are complete.`,
        actor: req.user._id,
      });
      await request.save();
      await syncLinkedStockOrder(request, req.user._id, req.app.get("io"), { quoteInvalidated: true });
      return res.json(request);
    }
    request.quoteExpiresAt = quoteExpiryFrom(now);
    request.quoteExtendedAt = now;
    request.quoteExtensionCount = 1;
    request.events.push({ type: "quote_extended", label: "Quote extended", note: "Stock and price reconfirmed; valid for another 12 hours.", actor: req.user._id });
    await request.save();
    await syncLinkedStockOrder(request, req.user._id, req.app.get("io"));
    res.json(request);
  } catch (error) { next(error); }
});

router.post("/:id/reopen-item", protect, requireRole("admin"), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid stock request ID." });
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (!["checking", "partial", "customer_action", "quoted"].includes(request.status)) {
      return res.status(409).json({ message: "This stock request can no longer be corrected." });
    }
    const item = request.items.id(String(req.body?.itemId || ""));
    if (!item) return res.status(404).json({ message: "Stock request item not found." });
    if (request.status === "quoted" && stockRequestItemAvailability(item) !== "available") {
      return res.status(409).json({ message: "This item was not included in the active quote and cannot be changed here." });
    }
    if (stockRequestItemAvailability(item) === "pending") {
      return res.status(409).json({ message: "This item is already awaiting an availability decision." });
    }
    const invalidatedQuote = request.status === "quoted";
    item.availabilityStatus = "pending";
    item.confirmedQuantity = null;
    item.confirmedAt = null;
    item.confirmedBy = null;
    item.unavailableReason = "";
    request.status = "partial";
    request.customerDecision = null;
    request.quoteExpiresAt = null;
    request.events.push({
      type: "stock_item_reopened",
      label: "Item reopened for correction",
      note: `${item.name}: ${String(req.body?.reason || "Staff requested a fresh item decision.").trim().slice(0, 500)}`,
      actor: req.user._id,
    });
    if (invalidatedQuote) {
      request.events.push({
        type: "quote_invalidated",
        label: "Active quote withdrawn",
        note: "The quote is paused until the corrected item decision is confirmed.",
        actor: req.user._id,
      });
    }
    await request.save();
    await syncLinkedStockOrder(request, req.user._id, req.app.get("io"), { quoteInvalidated: invalidatedQuote });
    res.json(request);
  } catch (error) { next(error); }
});

router.post("/:id/request-refresh", optionalAuth, async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: "Stock request not found." });
    const request = await StockRequest.findById(req.params.id);
    if (!request || !authorizeStockRequestCustomer(request, req)) return res.status(404).json({ message: "Stock request not found." });
    if (request.status !== "expired") return res.status(409).json({ message: "Only an expired quote can be refreshed." });
    if (request.quoteRefreshRequestedAt) return res.json(request);

    const now = new Date();
    const update = buildExpiredQuoteRefreshRequestUpdate(request, req.user?._id || null, now);
    const updated = await StockRequest.findOneAndUpdate(
      { _id: request._id, status: "expired", quoteRefreshRequestedAt: null },
      update,
      { new: true }
    );
    if (!updated) {
      const current = await StockRequest.findById(request._id);
      if (current?.status === "expired" && current.quoteRefreshRequestedAt) return res.json(current);
      return res.status(409).json({ message: "The quote state changed. Refresh the request before trying again." });
    }

    const linkedOrder = await Order.findOne({ stockRequest: updated._id });
    if (linkedOrder) emitOrderEvent(req.app.get("io"), "order-details-updated", linkedOrder);
    res.json(updated);
  } catch (error) { next(error); }
});

router.post("/:id/recheck", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid stock request ID." });
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    const now = new Date();
    const update = buildExpiredQuoteRecheckUpdate(request, now);
    update.$push = {
      events: {
        type: "stock_recheck_started",
        label: "Stock recheck started",
        note: "Every item was reopened for a fresh supplier, quantity and price check. No new 12-hour quote is active until all required decisions are reconfirmed.",
        actor: req.user._id,
        createdAt: now,
      },
    };
    const updated = await StockRequest.findOneAndUpdate(
      { _id: req.params.id, status: "expired" },
      update,
      { new: true }
    );
    if (!updated) return res.status(409).json({ message: "Only an expired quote can start a stock recheck." });
    const linkedOrder = await Order.findOneAndUpdate(
      { stockRequest: updated._id, status: "expired" },
      {
        $push: {
          events: {
            type: "stock_recheck_started",
            label: "Stock recheck started",
            note: "The expired quote is being rechecked. It can only resume with fresh item confirmations.",
            actor: req.user._id,
            createdAt: now,
          },
        },
      },
      { new: true }
    );
    if (linkedOrder) emitOrderEvent(req.app.get("io"), "order-details-updated", linkedOrder);
    res.json(updated);
  } catch (error) { next(error); }
});

router.post("/:id/expire", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    if (request.status !== "quoted") return res.status(409).json({ message: "Only an issued quote can be expired." });
    if (request.quoteExpiresAt && request.quoteExpiresAt > new Date()) return res.status(409).json({ message: "This quote has not expired." });
    request.status = "expired";
    request.events.push({ type: "quote_expired", label: "Quote expired", note: "Stock remains set aside until staff confirms it was returned to available stock.", actor: req.user._id });
    await request.save();
    await expireLinkedStockOrder(request, "Staff expired the quote. Held stock remains unavailable until staff confirms its release.", req.app.get("io"));
    res.json(request);
  } catch (error) { next(error); }
});

router.post("/:id/release", protect, requirePermission("orders"), async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(400).json({ message: "Invalid stock request ID." });
    const request = await StockRequest.findById(req.params.id);
    if (!request) return res.status(404).json({ message: "Stock request not found." });
    const heldItems = validateHeldStockRelease(request, req.body?.physicallyReturned === true);
    const now = new Date();
    const namesAndQuantities = heldItems
      .map((item) => `${item.name} × ${item.confirmedQuantity ?? item.quantity}`)
      .join(", ");
    const event = {
      type: "held_stock_released",
      label: "Returned to available stock",
      note: `Staff confirmed physical return/release: ${namesAndQuantities}. This records the supplier hold as released; catalog inventory was not changed.`,
      actor: req.user._id,
      createdAt: now,
    };
    const released = await StockRequest.findOneAndUpdate(
      { _id: request._id, status: { $in: ["expired", "cancelled"] } },
      { $set: { status: "released" }, $push: { events: event } },
      { new: true }
    );
    if (!released) return res.status(409).json({ message: "This hold changed state before release could be recorded." });
    const order = await Order.findOne({ stockRequest: released._id });
    if (order?.status === "pending") {
      order.status = "cancelled";
      order.cancellationReason = "The stock quote expired and its held stock was released.";
      order.events.push({ type: "status_cancelled", label: "Order cancelled", note: order.cancellationReason, actor: req.user._id });
      await order.save();
      emitOrderEvent(req.app.get("io"), "order-status-updated", order);
    } else if (order) emitOrderEvent(req.app.get("io"), "order-details-updated", order);
    res.json(released);
  } catch (error) { next(error); }
});

module.exports = router;
