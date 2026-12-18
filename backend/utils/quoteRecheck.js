// Pure helpers for "ask for a fresh quote" (no database needed, so they can be tested alone).
const MAX_RECHECKS = 3;

// A customer can ask for a fresh quote once the old one ran out (expired, or its hold was released).
function canRecheckQuote(request, now = new Date()) {
  if (!request || (request.recheckCount || 0) >= MAX_RECHECKS) return false;
  if (["expired", "released"].includes(request.status)) return true;
  return request.status === "quoted" && Boolean(request.quoteExpiresAt) && new Date(request.quoteExpiresAt).getTime() <= now.getTime();
}

// Puts the request back to "checking" with nothing confirmed, so staff confirm availability and prices again.
function resetRequestForRecheck(request, now = new Date()) {
  request.status = "checking";
  request.quoteExpiresAt = null;
  request.quoteExtendedAt = null;
  request.quoteExtensionCount = 0;
  request.verificationTargetAt = null;
  request.recheckCount = (request.recheckCount || 0) + 1;
  for (const item of request.items) {
    item.supplier = null;
    item.confirmedQuantity = null;
    item.supplierUnitCost = null;
    item.confirmedCustomerPrice = null;
    item.transferTimeHours = null;
    item.confirmedAt = null;
    item.confirmedBy = null;
  }
  request.events.push({ type: "quote_recheck_requested", label: "Fresh quote requested", note: "The customer asked for availability and prices to be checked again.", createdAt: now });
  return request;
}

module.exports = { MAX_RECHECKS, canRecheckQuote, resetRequestForRecheck };
