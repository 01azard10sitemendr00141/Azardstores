const mongoose = require("mongoose");
const { Schema } = mongoose;

// Who did what, and why, for sensitive staff actions (staff changes, manual
// Store Balance changes). Written once, never edited.
const adminAuditLogSchema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  action: { type: String, required: true },
  target: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  reason: { type: String, default: "", maxlength: 500 },
  detail: { type: Schema.Types.Mixed, default: {} },
  createdAt: { type: Date, default: Date.now, index: true },
}, { timestamps: false });

module.exports = mongoose.model("AdminAuditLog", adminAuditLogSchema);
