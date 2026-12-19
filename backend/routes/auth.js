const express = require("express");
const mongoose = require("mongoose");
const crypto = require("crypto");
const axios = require("axios");
const { body, validationResult } = require("express-validator");
const { parseListQuery, escapeRegex } = require("../utils/listQuery");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Order = require("../models/Order");
const StoreBalanceTransaction = require("../models/StoreBalanceTransaction");
const AdminAuditLog = require("../models/AdminAuditLog");
const { protect, requireRole, setAuthCookie, clearAuthCookie, signAuthToken, requirePermission } = require("../middleware/auth");
const { sendPasswordResetEmail, sendVerificationEmail, sendCheckoutEmailCode } = require("../utils/email");
const { normalizePhone } = require("../utils/normalizePhone");
const { levelOf, permissionsOf } = require("../utils/permissions");
const { parseIdentifier, isKenyanMobile, EMAIL_PATTERN } = require("../utils/identifier");
const { getVerificationCapabilities, isEmailVerificationLive } = require("../config/verification");
const { claimPendingGuestBalance } = require("../utils/storeBalance");
const { emitStoreBalanceUpdated } = require("../utils/orderRealtime");
const { digestOtp, verifyOtp } = require("../utils/otp");
const { startPhoneReset, collectResetToken, verifyResetCode, accountForPhone } = require("../utils/phoneReset");
const { sendSms } = require("../utils/sms");

const router = express.Router();
const PASSWORD_POLICY_MESSAGE = "Password must be at least 8 characters and no more than 72 UTF-8 bytes.";

function isValidPassword(password) {
  return typeof password === "string" && Array.from(password).length >= 8 && Buffer.byteLength(password, "utf8") <= 72;
}

function sanitizeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    storeBalance: Number(user.storeBalance || 0),
    savedDeliveryAddress: user.savedDeliveryAddress || { county: "", town: "", address: "", routeId: "" },
    role: user.role,
    staffLevel: levelOf(user),
    permissions: permissionsOf(user),
    accountSetupStage: user.accountSetupStage || "complete",
    isEmailVerified: user.isEmailVerified,
    isPhoneVerified: user.isPhoneVerified,
    createdAt: user.createdAt,
  };
}

function exactEmailRegex(email) {
  return new RegExp(`^${String(email || "").trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
}

async function linkVerifiedGuestOrders(user, io = null) {
  if (!user?.isEmailVerified) return 0;
  const email = String(user.email || "").trim().toLowerCase();
  if (!email) return 0;
  const matchingUsers = await User.find({ email: exactEmailRegex(email) }).select("_id").limit(2);
  if (matchingUsers.length !== 1 || String(matchingUsers[0]._id) !== String(user._id)) {
    const error = new Error("This email is linked to multiple accounts. Contact Azard Stores to resolve the duplicate before linking guest orders.");
    error.statusCode = 409;
    throw error;
  }
  await Order.updateMany(
    { user: null, "guestInfo.email": exactEmailRegex(email) },
    { $set: { user: user._id } }
  );
  const claimedAmount = await claimPendingGuestBalance(user);
  const refreshed = await User.findById(user._id).select("storeBalance");
  if (refreshed) user.storeBalance = refreshed.storeBalance;
  if (claimedAmount > 0 && io) {
    const claimedOrders = await Order.find({ user: user._id, "guestInfo.email": exactEmailRegex(email) }).select("_id").lean();
    emitStoreBalanceUpdated(io, user._id, claimedOrders.map((order) => order._id));
  }
  return claimedAmount;
}

// Limit auth attempts to slow down brute-force / credential stuffing
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { message: "Too many attempts, please try again later" },
});
const resetStatusLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 150,
  message: { message: "Too many checks. Please try again shortly." },
});
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { message: "Too many password reset attempts. Please try again later." },
});

// GET /api/auth/verification-methods - which verification channels are
// actually usable right now (public — the signup/settings UI reads this to
// know what to show, rather than hardcoding it on the frontend).
router.get("/verification-methods", (req, res) => {
  res.json(getVerificationCapabilities());
});

// Sign-up and login accept either a phone number or an email. The form can
// send one "identifier" field, or separate email / phone fields.
function readSignupContacts(body) {
  let email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  let phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (body.identifier !== undefined) {
    const parsed = parseIdentifier(body.identifier);
    if (!parsed) return { error: "Enter a valid email address or Kenyan mobile number" };
    if (parsed.type === "email") email = parsed.value;
    else phone = parsed.value;
  }
  if (!email && !phone) return { error: "Enter your phone number or email" };
  if (email && (email.length > 254 || !EMAIL_PATTERN.test(email))) return { error: "Enter a valid email address up to 254 characters" };
  if (phone && !isKenyanMobile(phone)) return { error: "Enter a valid Kenyan mobile number" };
  return { email, phone: phone ? normalizePhone(phone) : "" };
}

// POST /api/auth/signup
router.post(
  "/signup",
  authLimiter,
  [
    body("name").trim().isLength({ min: 1, max: 100 }).withMessage("Name must be between 1 and 100 characters"),
    body("password").custom(isValidPassword).withMessage(PASSWORD_POLICY_MESSAGE),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }
      const contacts = readSignupContacts(req.body);
      if (contacts.error) return res.status(400).json({ message: contacts.error });

      const { name, password } = req.body;
      const { email, phone } = contacts;

      if (email) {
        const existing = await User.findOne({ email: exactEmailRegex(email) }).select("_id");
        if (existing) return res.status(400).json({ message: "An account with this email already exists" });
      }
      if (phone) {
        const existingPhone = await User.findOne({ phone }).select("_id");
        if (existingPhone) return res.status(400).json({ message: "An account with this phone number already exists" });
      }

      const user = await User.create({ name, ...(email ? { email } : {}), password, phone });

      // Email sign-ups get a verification link (required before paying).
      // Phone-only sign-ups verify the phone with a WhatsApp code and add an
      // email later, from the same place.
      if (email) {
        const verificationToken = crypto.randomBytes(32).toString("hex");
        user.emailVerificationToken = crypto.createHash("sha256").update(verificationToken).digest("hex");
        user.emailVerificationExpires = Date.now() + 24 * 60 * 60 * 1000; // 24h
        await user.save();
        await sendVerificationEmail(user.email, verificationToken).catch((err) =>
          console.error("Failed to send verification email:", err.message)
        );
      }

      const token = signAuthToken(user);
      setAuthCookie(res, token);
      res.status(201).json({ token, user: sanitizeUser(user) });
    } catch (err) {
      if (err?.code === 11000) return res.status(400).json({ message: "An account with these details already exists" });
      next(err);
    }
  }
);

// POST /api/auth/login - phone or email, plus password.
// ---- Email/phone first sign-in -------------------------------------------------
// Step 1 (identify): tells the app what to ask next for this email or phone:
//   "password" - finished account, "setup" - account made automatically from a
//   request but never finished, "new" - no account yet.
function maskEmail(email) {
  const [name = "", domain = ""] = String(email || "").split("@");
  return name ? `${name[0]}${"*".repeat(Math.max(2, Math.min(name.length - 1, 5)))}@${domain}` : "";
}

async function findAccountsFor(identifier) {
  const filter = identifier.type === "email" ? { email: exactEmailRegex(identifier.value) } : { phone: identifier.value };
  return User.find(filter).select("email accountSetupStage").limit(2);
}

const accountIsPending = (user) => Boolean(user.accountSetupStage && user.accountSetupStage !== "complete");

router.post("/identify", authLimiter, async (req, res, next) => {
  try {
    const identifier = parseIdentifier(req.body.identifier);
    if (!identifier) return res.status(400).json({ message: "Enter a valid email address or Kenyan mobile number" });
    const users = await findAccountsFor(identifier);
    if (users.length > 1) return res.status(409).json({ message: "This contact is linked to more than one account. Contact Azard Stores to fix it." });
    const user = users[0];
    if (!user) return res.json({ state: "new", type: identifier.type });
    if (accountIsPending(user)) {
      return res.json({
        state: "setup",
        type: identifier.type,
        maskedEmail: maskEmail(user.email),
        canEmailCode: Boolean(user.email) && isEmailVerificationLive(),
      });
    }
    res.json({ state: "password", type: identifier.type });
  } catch (err) { next(err); }
});

// Step 2 for unfinished accounts: email a 6-digit code to the address on the account.
router.post("/setup-account/send", authLimiter, async (req, res, next) => {
  try {
    const identifier = parseIdentifier(req.body.identifier);
    if (!identifier) return res.status(400).json({ message: "Enter a valid email address or Kenyan mobile number" });
    const filter = identifier.type === "email" ? { email: exactEmailRegex(identifier.value) } : { phone: identifier.value };
    const users = await User.find(filter).select("+checkoutEmailOtpSentAt").limit(2);
    const user = users.length === 1 ? users[0] : null;
    // Same answer whether or not the account exists or needs a code.
    if (!user || !accountIsPending(user)) return res.json({ sent: true });
    if (!user.email || !isEmailVerificationLive()) {
      return res.status(503).json({ message: "We can't email a code right now. Message Azard Stores on WhatsApp and we will help you." });
    }
    const now = Date.now();
    if (user.checkoutEmailOtpSentAt && now - user.checkoutEmailOtpSentAt.getTime() < 60_000) {
      return res.status(429).json({ message: "Please wait a minute before requesting another code." });
    }
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    user.checkoutEmailOtpHash = digestOtp(code);
    user.checkoutEmailOtpExpires = now + 10 * 60 * 1000;
    user.checkoutEmailOtpAttempts = 0;
    user.checkoutEmailOtpSentAt = now;
    await user.save();
    try {
      await sendCheckoutEmailCode(user.email, code);
    } catch (err) {
      user.checkoutEmailOtpHash = undefined;
      user.checkoutEmailOtpExpires = undefined;
      user.checkoutEmailOtpSentAt = undefined;
      await user.save();
      console.error("Failed to send account setup code:", err.message);
      return res.status(502).json({ message: "We couldn't send your code. Please try again shortly." });
    }
    res.json({ sent: true, maskedEmail: maskEmail(user.email) });
  } catch (err) { next(err); }
});

// Step 3: the emailed code proves the email, so the customer can now choose a password and is signed in.
router.post(
  "/setup-account/verify",
  authLimiter,
  [
    body("code").matches(/^\d{6}$/).withMessage("Enter the 6-digit code from your email"),
    body("password").custom(isValidPassword).withMessage(PASSWORD_POLICY_MESSAGE),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
      const identifier = parseIdentifier(req.body.identifier);
      if (!identifier) return res.status(400).json({ message: "Enter a valid email address or Kenyan mobile number" });
      const filter = identifier.type === "email" ? { email: exactEmailRegex(identifier.value) } : { phone: identifier.value };
      const users = await User.find(filter).select("+password +tokenVersion +checkoutEmailOtpHash +checkoutEmailOtpExpires +checkoutEmailOtpAttempts").limit(2);
      const user = users.length === 1 ? users[0] : null;
      const expired = { message: "That code has expired. Request a new one." };
      if (!user || !accountIsPending(user) || !user.checkoutEmailOtpHash || !user.checkoutEmailOtpExpires || user.checkoutEmailOtpExpires.getTime() <= Date.now()) {
        return res.status(400).json(expired);
      }
      if (user.checkoutEmailOtpAttempts >= 5) {
        user.checkoutEmailOtpHash = undefined;
        user.checkoutEmailOtpExpires = undefined;
        user.checkoutEmailOtpAttempts = 0;
        await user.save();
        return res.status(429).json({ message: "Too many incorrect attempts. Request a new code." });
      }
      if (!verifyOtp(req.body.code, user.checkoutEmailOtpHash)) {
        user.checkoutEmailOtpAttempts += 1;
        const attemptsLeft = Math.max(0, 5 - user.checkoutEmailOtpAttempts);
        if (!attemptsLeft) { user.checkoutEmailOtpHash = undefined; user.checkoutEmailOtpExpires = undefined; }
        await user.save();
        return res.status(attemptsLeft ? 400 : 429).json({
          message: attemptsLeft ? `Incorrect code. ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} remaining.` : "Too many incorrect attempts. Request a new code.",
        });
      }
      user.password = req.body.password;
      user.accountSetupStage = "complete";
      user.isEmailVerified = true;
      user.checkoutEmailOtpHash = undefined;
      user.checkoutEmailOtpExpires = undefined;
      user.checkoutEmailOtpAttempts = 0;
      user.checkoutEmailOtpSentAt = undefined;
      user.lastLoginAt = new Date();
      await user.save();
      const token = signAuthToken(user);
      setAuthCookie(res, token);
      res.json({ token, user: sanitizeUser(user) });
      Promise.resolve().then(() => linkVerifiedGuestOrders(user, req.app.get("io"))).catch((e) => console.error("Post-setup reconciliation failed:", e.message));
    } catch (err) { next(err); }
  }
);

// Body: { identifier, password } (older clients may still send { email, password }).
router.post(
  "/login",
  authLimiter,
  [body("password").notEmpty().withMessage("Password is required")],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }

      const identifier = parseIdentifier(req.body.identifier ?? req.body.email);
      if (!identifier) {
        return res.status(400).json({ message: "Enter a valid email address or Kenyan mobile number" });
      }
      const { password } = req.body;
      const filter = identifier.type === "email" ? { email: exactEmailRegex(identifier.value) } : { phone: identifier.value };
      const matchingUsers = await User.find(filter).select("+password +tokenVersion").limit(2);
      if (matchingUsers.length > 1) {
        return res.status(409).json({ message: `This ${identifier.type === "email" ? "email" : "phone number"} is linked to multiple accounts. Contact Azard Stores to resolve the duplicate before signing in.` });
      }
      const user = matchingUsers[0];

      if (!user || !(await user.comparePassword(password))) {
        return res.status(401).json({ message: "Invalid phone, email or password" });
      }
      if (user.accountSetupStage && user.accountSetupStage !== "complete") {
        return res.status(403).json({ message: "Finish setting up this account from the order page before signing in." });
      }

      user.lastLoginAt = new Date();
      const token = signAuthToken(user);
      setAuthCookie(res, token);
      res.json({ token, user: sanitizeUser(user) });

      // Authentication should finish immediately. Last-login tracking and
      // verified guest-order reconciliation can continue after the response
      // has been sent instead of making every login wait for database work.
      Promise.resolve()
        .then(async () => {
          await user.save();
          await linkVerifiedGuestOrders(user, req.app.get("io"));
        })
        .catch((backgroundError) => {
          console.error("Post-login account reconciliation failed:", backgroundError.message);
        });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/auth/google - "Continue with Google". Body { credential } is the
// ID token Google gave the browser. We ask Google to check it, then require
// that it was issued for our app and the email is verified. Staff accounts must
// use their password, so a Google account can never open the admin side.
router.post("/google", authLimiter, async (req, res, next) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return res.status(503).json({ message: "Google sign-in isn't available yet. Use your phone or email." });
    const credential = typeof req.body?.credential === "string" ? req.body.credential : "";
    if (!credential || credential.length > 4096) return res.status(400).json({ message: "Google sign-in failed. Please try again." });

    let claims;
    try {
      const verified = await axios.get("https://oauth2.googleapis.com/tokeninfo", { params: { id_token: credential }, timeout: 8000 });
      claims = verified.data;
    } catch {
      return res.status(401).json({ message: "Google sign-in failed. Please try again." });
    }
    const issuerOk = ["https://accounts.google.com", "accounts.google.com"].includes(claims.iss);
    const email = String(claims.email || "").trim().toLowerCase();
    if (claims.aud !== clientId || !issuerOk || String(claims.email_verified) !== "true" || !EMAIL_PATTERN.test(email) || Number(claims.exp) * 1000 < Date.now()) {
      return res.status(401).json({ message: "Google sign-in failed. Please try again." });
    }

    let user = await User.findOne({ email: exactEmailRegex(email) }).select("+tokenVersion");
    if (user?.role === "admin") return res.status(403).json({ message: "Staff accounts sign in with their password." });
    if (user && user.accountSetupStage && user.accountSetupStage !== "complete") {
      return res.status(403).json({ message: "Finish setting up this account from the order page before signing in." });
    }
    if (!user) {
      const name = String(claims.name || email.split("@")[0]).trim().slice(0, 100) || "Customer";
      // Google accounts get an unusable random password; they can set one with "Forgot password".
      user = await User.create({ name, email, password: `${crypto.randomBytes(24).toString("base64url")}aA1!`, isEmailVerified: true });
      user = await User.findById(user._id).select("+tokenVersion");
    } else if (!user.isEmailVerified) {
      user.isEmailVerified = true; // Google has just proved they own this email
    }
    user.lastLoginAt = new Date();
    await user.save();
    const token = signAuthToken(user);
    setAuthCookie(res, token);
    res.json({ token, user: sanitizeUser(user) });
    linkVerifiedGuestOrders(user, req.app.get("io")).catch((err) => console.error("Post-login reconciliation failed:", err.message));
  } catch (err) {
    if (err?.code === 11000) return res.status(409).json({ message: "Please try again." });
    next(err);
  }
});

// POST /api/auth/add-email - signed-in customers who joined with a phone
// number add an email here. A verification link goes to it; the email must be
// verified before paying.
router.post(
  "/add-email",
  protect,
  authLimiter,
  [body("email").trim().isEmail().isLength({ max: 254 }).withMessage("Enter a valid email address up to 254 characters")],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
      if (req.user.email) return res.status(400).json({ message: "This account already has an email address" });

      const email = req.body.email.trim().toLowerCase();
      const taken = await User.findOne({ email: exactEmailRegex(email) }).select("_id");
      if (taken) return res.status(400).json({ message: "An account with this email already exists" });

      const verificationToken = crypto.randomBytes(32).toString("hex");
      const user = await User.findOneAndUpdate(
        { _id: req.user._id, $or: [{ email: { $exists: false } }, { email: null }, { email: "" }] },
        { $set: {
          email,
          isEmailVerified: false,
          emailVerificationToken: crypto.createHash("sha256").update(verificationToken).digest("hex"),
          emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
        } },
        { new: true }
      );
      if (!user) return res.status(400).json({ message: "This account already has an email address" });

      await sendVerificationEmail(user.email, verificationToken).catch((err) =>
        console.error("Failed to send verification email:", err.message)
      );
      res.json({ message: "We sent a verification link to your email.", user: sanitizeUser(user) });
    } catch (err) {
      if (err?.code === 11000) return res.status(400).json({ message: "An account with this email already exists" });
      next(err);
    }
  }
);

// POST /api/auth/logout - clears the browser session cookie.
router.post("/logout", (req, res) => {
  clearAuthCookie(res);
  res.json({ message: "Signed out" });
});

// GET /api/auth/me - get current logged-in user
router.get("/me", protect, async (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

router.post(
  "/set-checkout-password",
  protect,
  authLimiter,
  [body("password").custom(isValidPassword).withMessage(PASSWORD_POLICY_MESSAGE)],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
      if (req.user.accountSetupStage !== "password_required") {
        return res.status(409).json({ message: "This account is not waiting for a password setup." });
      }
      req.user.password = req.body.password;
      // If email can't be sent yet, a code could never arrive and the customer would
      // be locked out for good. Finish setup now; email is verified later once sending works.
      const emailLive = isEmailVerificationLive();
      req.user.accountSetupStage = emailLive ? "email_verification_required" : "complete";
      await req.user.save();
      res.json({
        message: emailLive ? "Password saved. Verify your email to unlock your account." : "Password saved. Your account is ready.",
        user: sanitizeUser(req.user),
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/auth/wishlist - account-owned customer wishlist.
router.get("/wishlist", protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+wishlistSlugs");
    res.json({ slugs: user?.wishlistSlugs || [] });
  } catch (err) { next(err); }
});

// PUT /api/auth/wishlist - replace atomically with a bounded list of catalog slugs.
router.put("/wishlist", protect, async (req, res, next) => {
  try {
    const supplied = req.body?.slugs;
    if (!Array.isArray(supplied) || supplied.length > 500 || supplied.some((slug) => typeof slug !== "string" || slug.trim().length > 160)) {
      return res.status(400).json({ message: "Wishlist must contain no more than 500 valid product identifiers" });
    }
    const slugs = [...new Set(supplied.map((slug) => slug.trim()).filter(Boolean))];
    const result = await User.updateOne({ _id: req.user._id }, { $set: { wishlistSlugs: slugs } });
    if (!result.matchedCount) return res.status(404).json({ message: "Account not found" });
    res.json({ slugs });
  } catch (err) { next(err); }
});

router.get("/store-balance", protect, async (req, res, next) => {
  try {
    // Retry any verified guest-order claims when the customer opens Billing.
    // The claim ledger is idempotent, so this is safe after transient failures.
    const claimedAmount = await claimPendingGuestBalance(req.user);
    if (claimedAmount > 0 && req.user.email) {
      const email = String(req.user.email || "").trim().toLowerCase();
      const claimedOrders = await Order.find({ user: req.user._id, "guestInfo.email": exactEmailRegex(email) }).select("_id").lean();
      emitStoreBalanceUpdated(req.app.get("io"), req.user._id, claimedOrders.map((order) => order._id));
    }
    const user = await User.findById(req.user._id).select("storeBalance");
    const ledgerOwner = await User.findById(req.user._id).select("+storeBalanceTransactions");
    const [ledgerTransactions, legacyTransactions] = await Promise.all([
      StoreBalanceTransaction.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(100).lean(),
      Promise.resolve((ledgerOwner?.storeBalanceTransactions || []).slice(-100).reverse().map((entry) => entry.toObject())),
    ]);
    const uniqueTransactions = new Map();
    for (const entry of [...ledgerTransactions, ...legacyTransactions]) {
      if (!uniqueTransactions.has(entry.reference)) uniqueTransactions.set(entry.reference, entry);
    }
    const transactions = [...uniqueTransactions.values()]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 100);
    const orderIds = transactions.map((entry) => entry.order).filter(Boolean);
    const relatedOrders = await Order.find({ _id: { $in: orderIds } }).select("_id status paymentStatus").lean();
    const orderById = new Map(relatedOrders.map((order) => [String(order._id), order]));
    res.json({
      balance: Number(user?.storeBalance || 0),
      transactions: transactions.map((entry) => {
        const orderId = entry.order?._id || entry.order;
        const order = orderId ? orderById.get(String(orderId)) : null;
        return {
          ...entry,
          order: orderId || null,
          orderStatus: order?.status || "",
          orderPaymentStatus: order?.paymentStatus || "",
        };
      }),
    });
  } catch (err) { next(err); }
});

// GET /api/auth/admin/users - admin only. Paginated, searchable customer list.
router.get("/admin/users", protect, requirePermission("customers"), async (req, res, next) => {
  try {
    const { search, page, limit } = parseListQuery(req.query);
    const filter = {};
    if (search) {
      filter.$or = [
        { name: { $regex: escapeRegex(search), $options: "i" } },
        { email: { $regex: escapeRegex(search), $options: "i" } },
      ];
    }

    const skip = (page - 1) * limit;
    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      User.countDocuments(filter),
    ]);

    res.json({
      users: users.map(sanitizeUser),
      total,
      page,
      pages: Math.ceil(total / limit),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/admin/users/:id - admin only. One customer's profile plus
// their order history, so support/admin work doesn't require cross-
// referencing the Orders list by hand.
// POST /api/auth/admin/users/:id/store-balance - Owner and Manager only.
// Body: { type: "add" | "deduct", amount, reason }. The reason is required;
// who, why and how much are recorded on the customer's activity and the audit log.
router.post("/admin/users/:id/store-balance", protect, requirePermission("balance"), async (req, res, next) => {
  try {
    const type = req.body?.type;
    const amount = Math.round(Number(req.body?.amount) * 100) / 100;
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!["add", "deduct"].includes(type)) return res.status(400).json({ message: "Choose add or deduct" });
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) return res.status(400).json({ message: "Enter an amount between KSh 0.01 and KSh 1,000,000" });
    if (reason.length < 8 || reason.length > 500) return res.status(400).json({ message: "Enter the reason for this change (8 to 500 characters)" });
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Customer not found" });
    const customer = await User.findOne({ _id: req.params.id, role: "customer" }).select("_id");
    if (!customer) return res.status(404).json({ message: "Customer not found" });

    const updated = await User.findOneAndUpdate(
      type === "deduct" ? { _id: customer._id, storeBalance: { $gte: amount } } : { _id: customer._id },
      { $inc: { storeBalance: type === "add" ? amount : -amount } },
      { new: true }
    );
    if (!updated) return res.status(409).json({ message: "The customer's Store Balance is lower than that amount" });
    await StoreBalanceTransaction.create({
      user: customer._id,
      type: type === "add" ? "admin_credit" : "admin_deduct",
      amount,
      balanceAfter: Number(updated.storeBalance || 0),
      reference: `admin:${crypto.randomUUID()}`,
      description: type === "add" ? "Added by Azard Stores" : "Deducted by Azard Stores",
      actor: req.user._id,
      reason,
    });
    await AdminAuditLog.create({ actor: req.user._id, action: type === "add" ? "store_balance_added" : "store_balance_deducted", target: customer._id, reason, detail: { amount, balanceAfter: Number(updated.storeBalance || 0) } });
    emitStoreBalanceUpdated(req.app.get("io"), customer._id);
    res.json({ storeBalance: Number(updated.storeBalance || 0) });
  } catch (err) { next(err); }
});

router.get("/admin/users/:id", protect, requirePermission("customers"), async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ message: "User not found" });

    const orders = await Order.find({ user: user._id }).sort({ createdAt: -1 });

    res.json({ user: sanitizeUser(user), orders });
  } catch (err) {
    next(err);
  }
});

// PUT /api/auth/me - update the logged-in user's own name/phone.
// Email is intentionally not editable here — it's tied to verification.
router.put(
  "/me",
  protect,
  [body("name").trim().isLength({ min: 1, max: 100 }).withMessage("Name must be between 1 and 100 characters")],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }

      const { name, phone, savedDeliveryAddress } = req.body;
      req.user.name = name;
      if (savedDeliveryAddress !== undefined) {
        if (!savedDeliveryAddress || typeof savedDeliveryAddress !== "object" || Array.isArray(savedDeliveryAddress)) return res.status(400).json({ message: "Enter a valid saved delivery address" });
        const { county = "", town = "", address = "", routeId = "" } = savedDeliveryAddress;
        if (![county, town, address, routeId].every((value) => typeof value === "string") || county.length > 100 || town.length > 100 || address.length > 1000 || routeId.length > 64) return res.status(400).json({ message: "Saved delivery address details are invalid or too long" });
        req.user.savedDeliveryAddress = { county: county.trim(), town: town.trim(), address: address.trim(), routeId: routeId.trim() };
      }
      if (phone !== undefined) {
        if (typeof phone !== "string") return res.status(400).json({ message: "Enter a valid Kenyan mobile number" });
        const normalizedPhone = normalizePhone(phone);
        if (phone.trim() && !/^254[17]\d{8}$/.test(normalizedPhone)) return res.status(400).json({ message: "Enter a valid Kenyan mobile number" });
        if (normalizedPhone !== req.user.phone) {
          req.user.phone = normalizedPhone;
          req.user.isPhoneVerified = false;
          req.user.phoneOtpHash = undefined;
          req.user.phoneOtpExpires = undefined;
          req.user.phoneOtpAttempts = 0;
        }
      }
      await req.user.save();

      res.json({ user: sanitizeUser(req.user) });
    } catch (err) {
      next(err);
    }
  }
);

// PUT /api/auth/change-password - logged-in users only. body: { currentPassword, newPassword }
router.put(
  "/change-password",
  protect,
  authLimiter,
  [
    body("currentPassword").notEmpty().withMessage("Current password is required"),
    body("newPassword").custom(isValidPassword).withMessage(PASSWORD_POLICY_MESSAGE),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }

      const { currentPassword, newPassword } = req.body;
      const user = await User.findById(req.user._id).select("+password +tokenVersion");

      if (!(await user.comparePassword(currentPassword))) {
        return res.status(400).json({ message: "Current password is incorrect" });
      }

      user.password = newPassword; // pre-save hook hashes this
      user.tokenVersion = Number(user.tokenVersion || 0) + 1;
      await user.save();

      const token = signAuthToken(user);
      setAuthCookie(res, token);
      res.json({ message: "Password updated successfully", token });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/auth/verify-email?token=...
router.get("/verify-email", async (req, res, next) => {
  try {
    const { token } = req.query;
    if (!token) return res.status(400).json({ message: "Verification token is required" });

    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");
    const user = await User.findOne({
      emailVerificationToken: hashedToken,
      emailVerificationExpires: { $gt: Date.now() },
    }).select("+emailVerificationToken +emailVerificationExpires");

    if (!user) {
      return res.status(400).json({ message: "Verification link is invalid or has expired" });
    }

    user.isEmailVerified = true;
    if (user.accountSetupStage === "email_verification_required") user.accountSetupStage = "complete";
    user.emailVerificationToken = undefined;
    user.emailVerificationExpires = undefined;
    await user.save();
    await linkVerifiedGuestOrders(user, req.app.get("io"));

    res.json({ message: "Email verified successfully" });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/resend-verification-email - logged-in users only
router.post("/resend-verification-email", protect, authLimiter, async (req, res, next) => {
  try {
    if (!req.user.email) return res.status(400).json({ message: "Add your email address first" });
    if (req.user.isEmailVerified) {
      return res.json({ message: "Your email is already verified" });
    }
    if (!isEmailVerificationLive()) {
      return res.json({ message: "Email verification isn't set up yet — no action needed for now" });
    }

    const verificationToken = crypto.randomBytes(32).toString("hex");
    req.user.emailVerificationToken = crypto.createHash("sha256").update(verificationToken).digest("hex");
    req.user.emailVerificationExpires = Date.now() + 24 * 60 * 60 * 1000;
    await req.user.save();

    await sendVerificationEmail(req.user.email, verificationToken).catch((err) =>
      console.error("Failed to send verification email:", err.message)
    );

    res.json({ message: "Verification email queued for delivery. It should arrive shortly." });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/send-checkout-email-otp - signed-in checkout verification
router.post("/send-checkout-email-otp", protect, authLimiter, async (req, res, next) => {
  try {
    if (!req.user.email) return res.status(400).json({ message: "Add your email address first" });
    if (req.user.isEmailVerified) return res.json({ message: "Your email is already verified", verified: true });
    if (!isEmailVerificationLive()) {
      return res.status(503).json({ message: "Email verification is not available right now. Please try again later." });
    }

    const user = await User.findById(req.user._id).select("+checkoutEmailOtpHash +checkoutEmailOtpExpires +checkoutEmailOtpAttempts +checkoutEmailOtpSentAt");
    const now = Date.now();
    if (user.checkoutEmailOtpSentAt && now - user.checkoutEmailOtpSentAt.getTime() < 60_000) {
      return res.status(429).json({ message: "Please wait a minute before requesting another code." });
    }

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    user.checkoutEmailOtpHash = digestOtp(code);
    user.checkoutEmailOtpExpires = now + 10 * 60 * 1000;
    user.checkoutEmailOtpAttempts = 0;
    user.checkoutEmailOtpSentAt = now;
    await user.save();

    try {
      await sendCheckoutEmailCode(user.email, code);
    } catch (err) {
      user.checkoutEmailOtpHash = undefined;
      user.checkoutEmailOtpExpires = undefined;
      user.checkoutEmailOtpAttempts = 0;
      user.checkoutEmailOtpSentAt = undefined;
      await user.save();
      console.error("Failed to send checkout email code:", err.message);
      return res.status(502).json({ message: "We couldn't send your code. Please try again shortly." });
    }

    return res.json({ message: "A 6-digit verification code has been sent to your email." });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/verify-checkout-email-otp - body: { code }
router.post(
  "/verify-checkout-email-otp",
  protect,
  authLimiter,
  [body("code").matches(/^\d{6}$/).withMessage("Enter the 6-digit code from your email")],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) return res.status(400).json({ message: errors.array()[0].msg });
      if (req.user.isEmailVerified) return res.json({ message: "Your email is already verified", user: sanitizeUser(req.user) });

      const user = await User.findById(req.user._id).select("+checkoutEmailOtpHash +checkoutEmailOtpExpires +checkoutEmailOtpAttempts +emailVerificationToken +emailVerificationExpires");
      if (!user.checkoutEmailOtpHash || !user.checkoutEmailOtpExpires || user.checkoutEmailOtpExpires.getTime() <= Date.now()) {
        return res.status(400).json({ message: "That code has expired. Request a new one." });
      }
      if (user.checkoutEmailOtpAttempts >= 5) {
        user.checkoutEmailOtpHash = undefined;
        user.checkoutEmailOtpExpires = undefined;
        user.checkoutEmailOtpAttempts = 0;
        await user.save();
        return res.status(429).json({ message: "Too many incorrect attempts. Request a new code." });
      }

      if (!verifyOtp(req.body.code, user.checkoutEmailOtpHash)) {
        user.checkoutEmailOtpAttempts += 1;
        const attemptsLeft = Math.max(0, 5 - user.checkoutEmailOtpAttempts);
        if (!attemptsLeft) {
          user.checkoutEmailOtpHash = undefined;
          user.checkoutEmailOtpExpires = undefined;
        }
        await user.save();
        return res.status(attemptsLeft ? 400 : 429).json({
          message: attemptsLeft ? `Incorrect code. ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} remaining.` : "Too many incorrect attempts. Request a new code.",
        });
      }

      user.isEmailVerified = true;
      if (user.accountSetupStage === "email_verification_required") user.accountSetupStage = "complete";
      user.checkoutEmailOtpHash = undefined;
      user.checkoutEmailOtpExpires = undefined;
      user.checkoutEmailOtpAttempts = 0;
      user.checkoutEmailOtpSentAt = undefined;
      user.emailVerificationToken = undefined;
      user.emailVerificationExpires = undefined;
      await user.save();
      await linkVerifiedGuestOrders(user, req.app.get("io"));
      return res.json({ message: "Email verified successfully", user: sanitizeUser(user) });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/auth/send-phone-otp - logged-in users only. body: { phone, channel }
// For SMS: we send the code to the user directly, they type it back to us.
// For WhatsApp (loop trick): the code is never sent by us — we hand the
// frontend a pre-filled wa.me link, the USER sends the code to our business
// number, and the webhook (routes/webhooks.js) catches it on the way in.
router.post(
  "/send-phone-otp",
  protect,
  authLimiter,
  [
    body("phone").trim().notEmpty().withMessage("Phone number is required").custom((value) => /^254[17]\d{8}$/.test(normalizePhone(value))).withMessage("Enter a valid Kenyan mobile number"),
    body("channel").isIn(["sms", "whatsapp"]).withMessage("Choose a valid verification channel"),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }

      const { channel } = req.body;
      const phone = normalizePhone(req.body.phone);
      if (req.user.isPhoneVerified && normalizePhone(req.user.phone) === phone) {
        return res.json({ message: "Your phone number is already verified.", verified: true });
      }
      const phoneTaken = await User.exists({ phone, _id: { $ne: req.user._id } });
      if (phoneTaken) return res.status(400).json({ message: "This phone number is already used by another account" });
      const caps = getVerificationCapabilities();

      if (!caps[channel]) {
        return res.status(503).json({
          message: `${channel === "sms" ? "SMS" : "WhatsApp"} verification isn't available yet — check back soon`,
        });
      }

      const now = Date.now();
      const otp = crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
      const user = await User.findOneAndUpdate(
        {
          _id: req.user._id,
          $or: [
            { phoneOtpSentAt: { $exists: false } },
            { phoneOtpSentAt: null },
            { phoneOtpSentAt: { $lte: new Date(now - 60_000) } },
          ],
        },
        {
          $set: {
            phone,
            phoneOtpHash: digestOtp(otp),
            phoneOtpExpires: new Date(now + 10 * 60 * 1000),
            phoneOtpAttempts: 0,
            phoneOtpSentAt: new Date(now),
            phoneOtpChannel: channel,
          },
        },
        { new: true, runValidators: true }
      ).select("+phoneOtpHash +phoneOtpExpires +phoneOtpAttempts +phoneOtpSentAt +phoneOtpChannel");
      if (!user) return res.status(429).json({ message: "Please wait a minute before requesting another verification code." });

      if (channel === "sms") {
        const message = `Your Azard Stores verification code is ${otp}. Enter it in your account to verify your phone. The code expires in 10 minutes.`;
        try {
          await sendSms(phone, message);
        } catch (err) {
          user.phoneOtpHash = undefined;
          user.phoneOtpExpires = undefined;
          user.phoneOtpAttempts = 0;
          user.phoneOtpSentAt = undefined;
          await user.save();
          console.error("Failed to send SMS OTP:", err.message);
          return res.status(502).json({ message: "We couldn't send the SMS code. Check the number or try again later." });
        }
        return res.json({ message: "We sent a verification code by SMS. Enter it here to verify your phone." });
      }

      // WhatsApp loop: build the deep link with the code pre-filled — the
      // frontend opens this so the user can just tap Send. The code is
      // deliberately visible here; the user is the one sending it to us,
      // not the other way round.
      const prefilledText = encodeURIComponent(`Verify my Azard Stores account: ${otp}`);
      const whatsappLink = `https://wa.me/${process.env.WHATSAPP_BUSINESS_NUMBER}?text=${prefilledText}`;

      res.json({
        message: "Open WhatsApp and tap Send to verify",
        whatsappLink,
        code: otp,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/auth/phone-verification-status - logged-in users only. Polled by
// the frontend after opening the WhatsApp link, since verification happens
// asynchronously via the webhook, not as a direct response to any request
// the browser makes.
router.get("/phone-verification-status", protect, async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select("+phoneOtpHash +phoneOtpExpires");
    const pending = Boolean(user.phoneOtpHash && user.phoneOtpExpires && user.phoneOtpExpires.getTime() > Date.now());
    res.json({ verified: Boolean(user.isPhoneVerified), pending });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/verify-phone-otp - logged-in users only. body: { otp }
router.post(
  "/verify-phone-otp",
  protect,
  authLimiter,
  [body("otp").isString().matches(/^\d{6}$/).withMessage("Enter the 6-digit code you received")],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
      }

      const user = await User.findById(req.user._id).select("+phoneOtpHash +phoneOtpExpires +phoneOtpAttempts +phoneOtpSentAt");
      if (!user.phoneOtpHash || !user.phoneOtpExpires || user.phoneOtpExpires < Date.now()) {
        return res.status(400).json({ message: "Code has expired — request a new one" });
      }
      if (user.phoneOtpAttempts >= 5) {
        user.phoneOtpHash = undefined;
        user.phoneOtpExpires = undefined;
        user.phoneOtpAttempts = 0;
        user.phoneOtpSentAt = undefined;
        await user.save();
        return res.status(429).json({ message: "Too many incorrect codes. Request a new verification code." });
      }

      if (!verifyOtp(req.body.otp.trim(), user.phoneOtpHash)) {
        const failedAttempt = await User.findOneAndUpdate(
          { _id: user._id, phoneOtpHash: user.phoneOtpHash, phoneOtpExpires: { $gt: new Date() }, phoneOtpAttempts: { $lt: 5 } },
          { $inc: { phoneOtpAttempts: 1 } },
          { new: true }
        ).select("+phoneOtpAttempts");
        if (!failedAttempt) return res.status(409).json({ message: "This verification code is no longer active. Request a new one." });
        const attemptsLeft = Math.max(0, 5 - failedAttempt.phoneOtpAttempts);
        if (attemptsLeft === 0) {
          await User.updateOne(
            { _id: user._id, phoneOtpHash: user.phoneOtpHash, phoneOtpAttempts: { $gte: 5 } },
            { $unset: { phoneOtpHash: "", phoneOtpExpires: "", phoneOtpSentAt: "" }, $set: { phoneOtpAttempts: 0 } }
          );
          return res.status(429).json({ message: "Too many incorrect codes. Request a new verification code." });
        }
        return res.status(400).json({ message: `Incorrect code. ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} remaining.` });
      }

      user.isPhoneVerified = true;
      user.phoneOtpHash = undefined;
      user.phoneOtpExpires = undefined;
      user.phoneOtpAttempts = 0;
      user.phoneOtpSentAt = undefined;
      await user.save();

      res.json({ message: "Phone number verified", user: sanitizeUser(user) });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/auth/forgot-password - body { identifier } (email or phone;
// older clients may send { email }).
// Email: a reset link goes to that address.
// Phone: the customer sends a code from their number on WhatsApp, then the
// browser collects a one-time reset token (GET /reset-status).
// Unknown emails and phones get the same answer as known ones.
router.post(
  "/forgot-password",
  passwordResetLimiter,
  async (req, res, next) => {
    try {
      const identifier = parseIdentifier(req.body.identifier ?? req.body.email);
      if (!identifier) return res.status(400).json({ message: "Enter a valid email address or Kenyan mobile number" });

      if (identifier.type === "phone") {
        // Use whichever channel is live: WhatsApp, then SMS, then the account's
        // email. The answer never says whether an account exists.
        const caps = getVerificationCapabilities();
        if (!caps.whatsapp && !caps.sms) {
          const account = await accountForPhone(identifier.value);
          if (account?.email) {
            const resetToken = crypto.randomBytes(32).toString("hex");
            const now = new Date();
            const owner = await User.findOneAndUpdate(
              { _id: account._id, $or: [{ resetPasswordSentAt: null }, { resetPasswordSentAt: { $exists: false } }, { resetPasswordSentAt: { $lte: new Date(now.getTime() - 60_000) } }] },
              { $set: { resetPasswordToken: crypto.createHash("sha256").update(resetToken).digest("hex"), resetPasswordExpires: new Date(now.getTime() + 60 * 60 * 1000), resetPasswordSentAt: now } },
              { new: true }
            );
            if (owner) await sendPasswordResetEmail(owner.email, resetToken).catch((err) => console.error("Failed to send reset email:", err.message));
          }
          return res.json({ method: "email", message: "If an account matches that number and has an email, we sent a reset link to it. If nothing arrives, message Azard Stores on WhatsApp and we will help you." });
        }
        const started = await startPhoneReset(identifier.value);
        if (!started) return res.status(429).json({ message: "Please wait a minute before trying again." });
        if (caps.whatsapp) {
          const text = encodeURIComponent(`Reset my Azard Stores password: ${started.code}`);
          return res.json({
            method: "whatsapp",
            message: "Open WhatsApp and tap Send to confirm it's you.",
            requestId: started.requestId,
            whatsappLink: `https://wa.me/${process.env.WHATSAPP_BUSINESS_NUMBER}?text=${text}`,
            code: started.code,
          });
        }
        const account = await accountForPhone(identifier.value);
        if (account) {
          await sendSms(identifier.value, `Azard Stores: your password reset code is ${started.code}. It expires in 10 minutes. Never share it.`)
            .catch((err) => console.error("Failed to send reset SMS:", err.message));
        }
        return res.json({ method: "sms", message: "If that number has an account, we sent a 6-digit code by SMS.", requestId: started.requestId });
      }

      const email = identifier.value;
      const resetToken = crypto.randomBytes(32).toString("hex");
      const now = new Date();
      const user = await User.findOneAndUpdate(
        {
          email: exactEmailRegex(email),
          $or: [
            { resetPasswordSentAt: null },
            { resetPasswordSentAt: { $exists: false } },
            { resetPasswordSentAt: { $lte: new Date(now.getTime() - 60_000) } },
          ],
        },
        { $set: {
          resetPasswordToken: crypto.createHash("sha256").update(resetToken).digest("hex"),
          resetPasswordExpires: new Date(now.getTime() + 60 * 60 * 1000),
          resetPasswordSentAt: now,
        } },
        { new: true }
      );

      // Keep the same response for unknown accounts and cooldown requests.
      if (!user) return res.json({ method: "email", message: "If an account matches that email, a reset link is queued for delivery." });

      await sendPasswordResetEmail(user.email, resetToken).catch((err) =>
        console.error("Failed to send reset email:", err.message)
      );

      res.json({ method: "email", message: "If an account matches that email, a reset link is queued for delivery." });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/auth/reset-by-code - body { requestId, code }: the SMS route.
router.post("/reset-by-code", passwordResetLimiter, async (req, res, next) => {
  try {
    const requestId = typeof req.body?.requestId === "string" ? req.body.requestId : "";
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!/^[a-f\d]{48}$/.test(requestId) || !/^\d{6}$/.test(code)) return res.status(400).json({ message: "Enter the 6-digit code" });
    const result = await verifyResetCode(requestId, code);
    if (result.status !== "approved") return res.status(400).json({ message: "That code is wrong or has expired." });
    res.json(result);
  } catch (err) { next(err); }
});

// GET /api/auth/reset-status?requestId=... - polled while the customer sends
// the WhatsApp message. Returns { status: "pending" | "expired" } or, once,
// { status: "approved", token } to use on /reset-password.
router.get("/reset-status", resetStatusLimiter, async (req, res, next) => {
  try {
    const requestId = typeof req.query.requestId === "string" ? req.query.requestId : "";
    if (!/^[a-f\d]{48}$/.test(requestId)) return res.status(400).json({ message: "Reset request is invalid" });
    res.json(await collectResetToken(requestId));
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/reset-password
router.post(
  "/reset-password",
  passwordResetLimiter,
  [
    body("token").notEmpty().withMessage("Reset token is required"),
    body("password").custom(isValidPassword).withMessage(PASSWORD_POLICY_MESSAGE),
  ],
  async (req, res, next) => {
    try {
      const { token, password } = req.body;
      const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

      const tokenFilter = {
        resetPasswordToken: hashedToken,
        resetPasswordExpires: { $gt: Date.now() },
      };
      const userExists = await User.exists(tokenFilter);

      if (!userExists) {
        return res.status(400).json({ message: "Reset link is invalid or has expired" });
      }

      const passwordHash = await bcrypt.hash(password, 10);
      const user = await User.findOneAndUpdate(
        tokenFilter,
        {
          $set: { password: passwordHash },
          $inc: { tokenVersion: 1 },
          $unset: { resetPasswordToken: "", resetPasswordExpires: "" },
        },
        { new: true, runValidators: true }
      ).select("+tokenVersion");
      if (!user) return res.status(400).json({ message: "Reset link is invalid or has expired" });

      // The version bump signed out every other device; this one is signed in
      // with the new password straight away.
      const sessionToken = signAuthToken(user);
      setAuthCookie(res, sessionToken);
      res.json({ message: "Password has been reset. You are now signed in.", token: sessionToken, user: sanitizeUser(user) });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;
