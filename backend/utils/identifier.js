const { normalizePhone } = require("./normalizePhone");

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KENYAN_MOBILE = /^254[17]\d{8}$/;

function isKenyanMobile(raw) {
  return KENYAN_MOBILE.test(normalizePhone(raw));
}

// Login and sign-up accept "phone or email" in one field. Anything with an @
// is treated as an email; anything else must be a valid Kenyan mobile number.
// Returns { type: "email" | "phone", value } or null when it is neither.
function parseIdentifier(raw) {
  const text = String(raw ?? "").trim();
  if (!text || text.length > 254) return null;
  if (text.includes("@")) {
    return EMAIL_PATTERN.test(text) ? { type: "email", value: text.toLowerCase() } : null;
  }
  return isKenyanMobile(text) ? { type: "phone", value: normalizePhone(text) } : null;
}

module.exports = { parseIdentifier, isKenyanMobile, EMAIL_PATTERN };
