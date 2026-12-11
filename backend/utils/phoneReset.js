const crypto = require("crypto");
const User = require("../models/User");
const PhoneResetRequest = require("../models/PhoneResetRequest");
const { digestOtp, verifyOtp } = require("./otp");

const REQUEST_LIFETIME_MS = 10 * 60 * 1000;
const COOLDOWN_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESET_TOKEN_LIFETIME_MS = 15 * 60 * 1000;

const hashRequestId = (requestId) => crypto.createHash("sha256").update(String(requestId)).digest("hex");

// Start a reset for a normalized phone. Always succeeds in the same way
// whether or not an account exists, so the answer never reveals who has an
// account. Returns null while the one-minute cooldown for this number runs.
async function startPhoneReset(phone, now = Date.now()) {
  const recent = await PhoneResetRequest.exists({ phone, createdAt: { $gt: new Date(now - COOLDOWN_MS) } });
  if (recent) return null;
  const requestId = crypto.randomBytes(24).toString("hex");
  const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
  await PhoneResetRequest.create({
    requestIdHash: hashRequestId(requestId),
    phone,
    codeHash: digestOtp(code),
    expiresAt: new Date(now + REQUEST_LIFETIME_MS),
  });
  return { requestId, code };
}

// Called by the WhatsApp webhook for every inbound code. Returns true when the
// message belonged to a reset request (matched or not), so the caller stops.
async function handleResetMessage(fromPhone, code, now = Date.now()) {
  const request = await PhoneResetRequest.findOne({
    phone: fromPhone, approvedAt: null, consumedAt: null, expiresAt: { $gt: new Date(now) },
  }).sort({ createdAt: -1 });
  if (!request) return false;

  if (request.attempts >= MAX_ATTEMPTS) return true;
  if (!verifyOtp(code, request.codeHash)) {
    await PhoneResetRequest.updateOne({ _id: request._id }, { $inc: { attempts: 1 } });
    return true;
  }

  // Approve only when exactly one account owns this number.
  const owners = await User.find({ phone: fromPhone }).select("_id").limit(2);
  if (owners.length !== 1) return true;
  await PhoneResetRequest.updateOne(
    { _id: request._id, approvedAt: null },
    { $set: { approvedAt: new Date(now), user: owners[0]._id } }
  );
  return true;
}

// Polled by the browser that started the reset. Once the WhatsApp message has
// been received it hands out a one-time reset token (once, then never again).
async function collectResetToken(requestId, now = Date.now()) {
  const filter = { requestIdHash: hashRequestId(requestId), expiresAt: { $gt: new Date(now) } };
  const request = await PhoneResetRequest.findOne(filter);
  if (!request) return { status: "expired" };
  if (!request.approvedAt) return { status: "pending" };
  const claimed = await PhoneResetRequest.findOneAndUpdate(
    { ...filter, approvedAt: { $ne: null }, consumedAt: null },
    { $set: { consumedAt: new Date(now) } },
    { new: true }
  );
  if (!claimed) return { status: "expired" };

  const token = crypto.randomBytes(32).toString("hex");
  const updated = await User.updateOne(
    { _id: claimed.user },
    { $set: {
      resetPasswordToken: crypto.createHash("sha256").update(token).digest("hex"),
      resetPasswordExpires: new Date(now + RESET_TOKEN_LIFETIME_MS),
    } }
  );
  if (!updated.matchedCount) return { status: "expired" };
  return { status: "approved", token };
}

// SMS route (used when WhatsApp isn't connected): the customer types the code
// we texted them. Wrong codes count against a limit of 5; the same generic
// "invalid or expired" answer is given for every failure.
async function verifyResetCode(requestId, code, now = Date.now()) {
  const filter = { requestIdHash: hashRequestId(requestId), approvedAt: null, consumedAt: null, expiresAt: { $gt: new Date(now) } };
  const request = await PhoneResetRequest.findOne(filter);
  if (!request || request.attempts >= MAX_ATTEMPTS) return { status: "invalid" };
  if (!verifyOtp(String(code || ""), request.codeHash)) {
    await PhoneResetRequest.updateOne({ _id: request._id }, { $inc: { attempts: 1 } });
    return { status: "invalid" };
  }
  const owners = await User.find({ phone: request.phone }).select("_id").limit(2);
  if (owners.length !== 1) return { status: "invalid" };
  const approved = await PhoneResetRequest.updateOne({ _id: request._id, approvedAt: null }, { $set: { approvedAt: new Date(now), user: owners[0]._id } });
  if (!approved.modifiedCount) return { status: "invalid" };
  return collectResetToken(requestId, now);
}

// Code to text to a number, only when exactly one account owns it.
async function accountForPhone(phone) {
  const owners = await User.find({ phone }).select("_id email").limit(2);
  return owners.length === 1 ? owners[0] : null;
}

module.exports = { verifyResetCode, accountForPhone, startPhoneReset, handleResetMessage, collectResetToken, hashRequestId };
