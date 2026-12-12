// Staff management - Owner only. Staff are ordinary accounts promoted to a
// level (manager, orders, stock or owner). Changes sign the person out so the
// new level applies at once, and are recorded in the audit log.
const express = require("express");
const mongoose = require("mongoose");
const User = require("../models/User");
const AdminAuditLog = require("../models/AdminAuditLog");
const { protect, requirePermission } = require("../middleware/auth");
const { parseIdentifier } = require("../utils/identifier");
const { LEVELS, LEVEL_LABELS, levelOf } = require("../utils/permissions");

const router = express.Router();
router.use(protect, requirePermission("staff"));

const view = (user) => ({
  id: user._id, name: user.name, email: user.email || "", phone: user.phone || "",
  level: levelOf(user), levelLabel: LEVEL_LABELS[levelOf(user)], lastLoginAt: user.lastLoginAt || null,
});

const exactEmail = (email) => new RegExp(`^${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
const ownerFilter = { role: "admin", $or: [{ staffLevel: "owner" }, { staffLevel: { $exists: false } }, { staffLevel: null }] };

router.get("/", async (req, res, next) => {
  try {
    const staff = await User.find({ role: "admin" }).sort({ createdAt: 1 });
    res.json({ staff: staff.map(view), levels: Object.keys(LEVELS).map((key) => ({ key, label: LEVEL_LABELS[key] })) });
  } catch (err) { next(err); }
});

router.get("/audit", async (req, res, next) => {
  try {
    const entries = await AdminAuditLog.find().sort({ createdAt: -1 }).limit(100).populate("actor", "name").populate("target", "name");
    res.json(entries.map((e) => ({ id: e._id, action: e.action, actor: e.actor?.name || "", target: e.target?.name || "", reason: e.reason, detail: e.detail, createdAt: e.createdAt })));
  } catch (err) { next(err); }
});

// Promote an existing, email-verified account to staff.
router.post("/", async (req, res, next) => {
  try {
    const identifier = parseIdentifier(req.body?.identifier);
    const level = req.body?.level;
    if (!identifier) return res.status(400).json({ message: "Enter the person's email or phone number" });
    if (!LEVELS[level]) return res.status(400).json({ message: "Choose a staff level" });
    const matches = await User.find(identifier.type === "email" ? { email: exactEmail(identifier.value) } : { phone: identifier.value }).limit(2);
    if (matches.length !== 1) return res.status(404).json({ message: "No single account matches. Ask them to create an account first." });
    const target = matches[0];
    if (target.role === "admin") return res.status(409).json({ message: "This person is already staff" });
    if (!target.isEmailVerified) return res.status(409).json({ message: "They must verify their email before becoming staff" });
    const updated = await User.findOneAndUpdate({ _id: target._id, role: "customer" }, { $set: { role: "admin", staffLevel: level }, $inc: { tokenVersion: 1 } }, { new: true });
    if (!updated) return res.status(409).json({ message: "The account changed. Try again." });
    await AdminAuditLog.create({ actor: req.user._id, action: "staff_added", target: updated._id, detail: { level } });
    res.status(201).json(view(updated));
  } catch (err) { next(err); }
});

async function guardLastOwner(target) {
  if (levelOf(target) !== "owner") return true;
  return (await User.countDocuments(ownerFilter)) > 1;
}

router.put("/:id", async (req, res, next) => {
  try {
    const level = req.body?.level;
    if (!LEVELS[level]) return res.status(400).json({ message: "Choose a staff level" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Staff member not found" });
    if (String(req.params.id) === String(req.user._id)) return res.status(409).json({ message: "You can't change your own level" });
    const target = await User.findOne({ _id: req.params.id, role: "admin" });
    if (!target) return res.status(404).json({ message: "Staff member not found" });
    if (level !== "owner" && !(await guardLastOwner(target))) return res.status(409).json({ message: "There must always be at least one Owner" });
    const before = levelOf(target);
    const updated = await User.findOneAndUpdate({ _id: target._id, role: "admin" }, { $set: { staffLevel: level }, $inc: { tokenVersion: 1 } }, { new: true });
    await AdminAuditLog.create({ actor: req.user._id, action: "staff_level_changed", target: target._id, detail: { from: before, to: level } });
    res.json(view(updated));
  } catch (err) { next(err); }
});

router.delete("/:id", async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Staff member not found" });
    if (String(req.params.id) === String(req.user._id)) return res.status(409).json({ message: "You can't remove yourself" });
    const target = await User.findOne({ _id: req.params.id, role: "admin" });
    if (!target) return res.status(404).json({ message: "Staff member not found" });
    if (!(await guardLastOwner(target))) return res.status(409).json({ message: "There must always be at least one Owner" });
    await User.updateOne({ _id: target._id }, { $set: { role: "customer" }, $unset: { staffLevel: "" }, $inc: { tokenVersion: 1 } });
    await AdminAuditLog.create({ actor: req.user._id, action: "staff_removed", target: target._id, detail: { was: levelOf(target) } });
    res.json({ message: "Staff access removed" });
  } catch (err) { next(err); }
});

module.exports = router;
