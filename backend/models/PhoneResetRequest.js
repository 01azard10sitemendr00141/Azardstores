const mongoose = require("mongoose");
const { Schema } = mongoose;

// One "forgot password" attempt by phone. The customer proves they own the
// number by sending a code from it to the store's WhatsApp number; the
// webhook then marks the request approved. Nothing here is a password secret:
// the browser's request id and the code are stored only as hashes.
const phoneResetRequestSchema = new Schema({
  requestIdHash: { type: String, required: true, unique: true },
  phone: { type: String, required: true, index: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  user: { type: Schema.Types.ObjectId, ref: "User", default: null },
  approvedAt: { type: Date, default: null },
  consumedAt: { type: Date, default: null },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });

module.exports = mongoose.model("PhoneResetRequest", phoneResetRequestSchema);
